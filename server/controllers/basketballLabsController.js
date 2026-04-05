const fs = require("fs");
const path = require("path");

const DEFAULT_OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const MAX_STATS_CONTEXT_CHARS = 100_000;
const MAX_IMPROVEMENT_CONTEXT_CHARS = 16_000;
const MAX_STRATEGY_REFERENCE_CHARS = 120_000;
const MAX_MESSAGE_CHARS = 24_000;
const REQUEST_TIMEOUT_MS = 90_000;

const HOOPTACTICS_STRATEGIES_PATH = path.join(__dirname, "..", "data", "hooptactics_basketball_strategies.json");
const BASKETBALL_COACH_WEEKLY_STRATEGIES_PATH = path.join(
	__dirname,
	"..",
	"data",
	"basketball_coach_weekly_strategies.json"
);

/** Minified JSON string for the model; empty if file missing or invalid. */
const loadJsonStrategyReference = (filePath, logLabel) => {
	try {
		const raw = fs.readFileSync(filePath, "utf8");
		const compact = JSON.stringify(JSON.parse(raw));
		return compact.length > MAX_STRATEGY_REFERENCE_CHARS
			? compact.slice(0, MAX_STRATEGY_REFERENCE_CHARS)
			: compact;
	} catch (e) {
		console.warn(`[basketballLabs] ${logLabel} strategies JSON unavailable:`, e?.message || e);
		return "";
	}
};

const hooptacticsStrategiesReference = loadJsonStrategyReference(HOOPTACTICS_STRATEGIES_PATH, "Hooptactics");
const basketballCoachWeeklyStrategiesReference = loadJsonStrategyReference(
	BASKETBALL_COACH_WEEKLY_STRATEGIES_PATH,
	"Basketball Coach Weekly"
);

/** Rolling-window limit per IP (route is unauthenticated for mobile WebKit compatibility). */
const BASKETBALL_CHAT_RATE_WINDOW_MS = 60 * 60 * 1000;
const BASKETBALL_CHAT_MAX_PER_WINDOW = 90;
const basketballChatIpHits = new Map();

const basketballCoachRateLimited = (req) => {
	const raw =
		(typeof req.headers["x-forwarded-for"] === "string" && req.headers["x-forwarded-for"]) ||
		(typeof req.headers["x-real-ip"] === "string" && req.headers["x-real-ip"]) ||
		"";
	const ip = raw.split(",")[0]?.trim() || req.socket?.remoteAddress || "unknown";
	const now = Date.now();
	let hits = basketballChatIpHits.get(ip) || [];
	hits = hits.filter((t) => now - t < BASKETBALL_CHAT_RATE_WINDOW_MS);
	if (hits.length >= BASKETBALL_CHAT_MAX_PER_WINDOW) {
		basketballChatIpHits.set(ip, hits);
		return true;
	}
	hits.push(now);
	basketballChatIpHits.set(ip, hits);
	if (basketballChatIpHits.size > 50_000) {
		basketballChatIpHits.clear();
	}
	return false;
};

/** OpenRouter rejects `models` arrays longer than this (see API validation). */
const OPENROUTER_MODELS_MAX = 3;

/** Extra free models appended after the user’s pick for failover (OpenRouter `models`). Capped by {@link OPENROUTER_MODELS_MAX}. */
const FREE_MODEL_FALLBACKS = [
	"meta-llama/llama-3.3-70b-instruct:free",
	"mistralai/mistral-small-24b-instruct-2501:free",
	"openai/gpt-oss-20b:free",
];

/**
 * Prototype fallback: Hoops OpenRouter when env / *_FILE are unset (e.g. PaaS with no secrets configured).
 * Prefer OPENROUTER_API_KEY or LABS_BASKETBALL_OPENROUTER_API_KEY on the host for production; rotate this key if the repo is shared.
 */
const EMBEDDED_LABS_OPENROUTER_API_KEY =
	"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";


const getEnvValue = (keys, fallback = "") => {
	for (const key of keys) {
		const value = process.env[key];
		if (typeof value === "string" && value.trim() !== "") {
			return value.trim();
		}
	}
	return fallback;
};

const readApiKeyFromFileEnv = (envVarName) => {
	const p = process.env[envVarName];
	if (!p || typeof p !== "string" || !p.trim()) return "";
	try {
		const resolved = path.isAbsolute(p.trim()) ? p.trim() : path.join(__dirname, "..", p.trim());
		const v = fs.readFileSync(resolved, "utf8").trim();
		return v || "";
	} catch {
		return "";
	}
};

/** Same key sources as the rest of the API, plus Labs-specific override and Docker-style *_FILE envs. */
const getApiKey = () => {
	const fromEnv = getEnvValue(
		[
			"LABS_BASKETBALL_OPENROUTER_API_KEY",
			"labs_basketball_openrouter_api_key",
			"OPENROUTER_API_KEY",
			"openrouter_api_key",
			"BACKEND_OPENROUTER_API_KEY",
			"backend_openrouter_api_key",
		],
		""
	);
	if (fromEnv) return fromEnv;
	const fromLabsFile = readApiKeyFromFileEnv("LABS_BASKETBALL_OPENROUTER_API_KEY_FILE");
	if (fromLabsFile) return fromLabsFile;
	const fromGenericFile = readApiKeyFromFileEnv("OPENROUTER_API_KEY_FILE");
	if (fromGenericFile) return fromGenericFile;
	if (typeof EMBEDDED_LABS_OPENROUTER_API_KEY === "string" && EMBEDDED_LABS_OPENROUTER_API_KEY.trim()) {
		return EMBEDDED_LABS_OPENROUTER_API_KEY.trim();
	}
	return "";
};

const getOpenRouterUrl = () => {
	const u = getEnvValue(
		["OPENROUTER_API_URL", "openrouter_api_url", "BACKEND_OPENROUTER_API_URL", "backend_openrouter_api_url"],
		""
	);
	if (u && u.toLowerCase().includes("openrouter")) return u;
	return DEFAULT_OPENROUTER_URL;
};

const isAllowedFreeModel = (model) => {
	if (!model || typeof model !== "string") return false;
	const m = model.trim();
	if (m === "openrouter/free") return true;
	return m.endsWith(":free");
};

const buildFreeModelsList = (primary) => {
	const out = [];
	const add = (m) => {
		const t = typeof m === "string" ? m.trim() : "";
		if (t && isAllowedFreeModel(t) && !out.includes(t)) out.push(t);
	};
	add(primary);
	for (const m of FREE_MODEL_FALLBACKS) {
		add(m);
		if (out.length >= OPENROUTER_MODELS_MAX) break;
	}
	return out.slice(0, OPENROUTER_MODELS_MAX);
};

const formatOpenRouterError = (json) => {
	const e = json?.error;
	if (!e || typeof e !== "object") {
		return typeof json?.message === "string" && json.message.trim()
			? json.message.trim()
			: "OpenRouter request failed.";
	}
	let msg = String(e.message || "OpenRouter error").trim();
	const meta = e.metadata;
	if (meta && typeof meta === "object") {
		const provider = meta.provider_name;
		if (provider) msg += ` (${provider})`;
		const raw = meta.raw;
		if (typeof raw === "string" && raw.length > 0 && raw.length < 280) msg += `: ${raw}`;
		else if (raw && typeof raw === "object" && typeof raw.message === "string" && raw.message.length < 280) {
			msg += `: ${raw.message}`;
		}
	}
	return msg;
};

const normalizeMessages = (raw) => {
	if (!Array.isArray(raw)) return [];
	return raw
		.filter((x) => x && (x.role === "user" || x.role === "assistant"))
		.map((x) => ({
			role: x.role,
			content: String(x.content ?? "").slice(0, MAX_MESSAGE_CHARS),
		}))
		.filter((x) => x.content.length > 0);
};

/**
 * POST /api/labs/basketball/openrouter/chat
 * Body: { model, messages: [{role, content}], statsContext?: string, improvementContext?: string }
 */
const basketballOpenRouterChat = async (req, res) => {
	const apiKey = getApiKey();
	if (!apiKey) {
		return res.status(503).json({
			success: false,
			error:
				"OpenRouter API key not configured. On the host, set OPENROUTER_API_KEY or BACKEND_OPENROUTER_API_KEY (or LABS_BASKETBALL_OPENROUTER_API_KEY for Hoops only). Alternatively set OPENROUTER_API_KEY_FILE to an absolute path of a file containing the key. Do not commit API keys to git.",
		});
	}

	if (basketballCoachRateLimited(req)) {
		return res.status(429).json({
			success: false,
			error: "Too many coach requests from this network. Try again in about an hour.",
		});
	}

	const { model, messages, statsContext, improvementContext } = req.body || {};
	if (!isAllowedFreeModel(model)) {
		return res.status(400).json({
			success: false,
			error: "Choose a free model: openrouter/free or any model id ending in :free (see OpenRouter free collection).",
		});
	}

	const userMessages = normalizeMessages(messages);
	if (!userMessages.length) {
		return res.status(400).json({ success: false, error: "At least one user or assistant message is required." });
	}

	const systemParts = [
		"You are a supportive basketball performance coach. The user logs pickup or league games in an app.",
		"The system message includes PLAYER_LOG_JSON: their full game history in JSON (version + games array), identical to what they can export from the app.",
		"When HOME_IMPROVEMENT_TIPS_JSON is present, it lists the same three daily improvement suggestions shown on the app home screen (Improvements). Treat them as the user's current focus areas: reference, deepen, or prioritize them when the question is about practice, weaknesses, or what to work on—always alongside PLAYER_LOG_JSON when relevant.",
		"Before every answer, reason over that JSON when the user asks about performance, habits, trends, or practice: cite or paraphrase real dates, results, box stats, teammates, and notes. If the log is empty, say so and still help with general hoops advice.",
		"If data is sparse, say what would help next time (e.g. track minutes, opponents, or shot locations).",
		"Do not invent games or numbers that are not in the JSON.",
		"Format for a plain-text chat UI: use numbered lists (1. 2.) or lines starting with '- '. Do not use Markdown (no ** or __ for bold); use short CAPITAL labels or colons for emphasis instead.",
	];
	if (hooptacticsStrategiesReference) {
		systemParts.push(
			[
				"Reference knowledge base (JSON): structured index from HoopTactics (hooptactics.net) — sections, topics, principles, skill areas, and a tactical_glossary.",
				"Use it to suggest concrete ways to improve skills, habits, and basketball IQ (offense, defense, practice, game prep). Tie advice to the user's stats or question when possible.",
				"Paraphrase in your own words; when a recommendation maps clearly to a specific topic title or glossary term, you may name it briefly. Credit HoopTactics as the index source when appropriate.",
				hooptacticsStrategiesReference,
			].join("\n\n")
		);
	}
	if (basketballCoachWeeklyStrategiesReference) {
		systemParts.push(
			[
				"Additional reference knowledge base (JSON): structured index from Basketball Coach Weekly (basketballcoachweekly.net) — basketball tactics (offense/defense), coaching tips and advice, plays and situations, drills and skills, plus tactical_glossary and metadata.",
				"Use it together with HoopTactics and the user's log: drills, practice structure, press/zone/man concepts, plays, and youth or high-school–oriented coaching cues when relevant.",
				"Paraphrase in your own words; when a recommendation maps clearly to a topic or drill name from this index, you may name it briefly. Credit Basketball Coach Weekly when appropriate.",
				basketballCoachWeeklyStrategiesReference,
			].join("\n\n")
		);
	}
	if (statsContext && String(statsContext).trim()) {
		systemParts.push("PLAYER_LOG_JSON:\n" + String(statsContext).slice(0, MAX_STATS_CONTEXT_CHARS));
	}
	if (improvementContext && String(improvementContext).trim()) {
		systemParts.push(String(improvementContext).slice(0, MAX_IMPROVEMENT_CONTEXT_CHARS));
	}

	const fullMessages = [{ role: "system", content: systemParts.join("\n\n") }, ...userMessages];
	const modelsList = buildFreeModelsList(model.trim());

	const url = getOpenRouterUrl();
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

	try {
		const response = await fetch(url, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Authorization: `Bearer ${apiKey}`,
				"HTTP-Referer": process.env.OPENROUTER_HTTP_REFERER || "https://workbench.thinkermaker.studio",
				"X-Title": "Spark Labs Basketball",
			},
			body: JSON.stringify({
				model: modelsList[0],
				models: modelsList,
				messages: fullMessages,
				temperature: 0.6,
			}),
			signal: controller.signal,
		});

		const json = await response.json().catch(() => ({}));
		if (!response.ok) {
			const errMsg = formatOpenRouterError(json) || `OpenRouter request failed (${response.status})`;
			return res.status(response.status >= 400 && response.status < 600 ? response.status : 502).json({
				success: false,
				error: errMsg,
			});
		}

		const choice0 = json?.choices?.[0];
		if (choice0?.finish_reason === "error") {
			const errMsg =
				formatOpenRouterError(json) ||
				"The model stopped with an error. Try another free model from the dropdown.";
			return res.status(502).json({ success: false, error: errMsg });
		}

		const content = String(choice0?.message?.content ?? "").trim();
		const usedModel = json?.model || modelsList[0];
		if (!content) {
			if (json?.error) {
				return res.status(502).json({ success: false, error: formatOpenRouterError(json) });
			}
			return res.status(502).json({
				success: false,
				error: "Empty response from model. Try again or pick another free model.",
			});
		}

		return res.json({ success: true, content, model: usedModel });
	} catch (e) {
		const aborted = e?.name === "AbortError";
		return res.status(504).json({
			success: false,
			error: aborted ? "Request timed out. Try again or pick another model." : "OpenRouter request failed.",
		});
	} finally {
		clearTimeout(timer);
	}
};

const trimEnv = (v) => (typeof v === "string" ? v.trim() : "");

/**
 * GET /api/labs/basketball/public-config
 * Serves Supabase URL + anon key when the Vite build has no VITE_BASKETBALL_* vars.
 * Never exposes the service role key.
 */
const basketballPublicConfig = (_req, res) => {
	const url = trimEnv(process.env.BASKETBALL_SUPABASE_URL);
	const anonKey = trimEnv(process.env.BASKETBALL_SUPABASE_ANON_KEY);
	res.setHeader("Cache-Control", "no-store");
	if (url && anonKey) {
		return res.json({ configured: true, url, anonKey });
	}
	let reason = "missing_url_and_anon";
	if (url && !anonKey) reason = "missing_anon_key";
	else if (!url && anonKey) reason = "missing_url";
	return res.json({ configured: false, reason });
};

/** Must match `pinToSupabasePassword` in client/src/lib/basketballPinAuth.ts */
const HOOPS_PIN_PASSWORD_PREFIX = "HoopsPin1:";

/**
 * POST /api/labs/basketball/pin-register
 * Body: { email, pin } — creates a confirmed email user with derived password (service role).
 */
const basketballPinRegister = async (req, res) => {
	const baseUrl = trimEnv(process.env.BASKETBALL_SUPABASE_URL);
	const serviceKey = trimEnv(process.env.BASKETBALL_SUPABASE_SERVICE_ROLE_KEY);
	if (!baseUrl || !serviceKey) {
		return res.status(501).json({
			code: "ADMIN_UNAVAILABLE",
			error: "BASKETBALL_SUPABASE_URL and BASKETBALL_SUPABASE_SERVICE_ROLE_KEY must be set on the API.",
		});
	}
	const emailRaw = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
	const pinDigits =
		typeof req.body?.pin === "string" ? req.body.pin.replace(/\D/g, "").slice(0, 4) : "";
	if (!emailRaw || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw)) {
		return res.status(400).json({ error: "Invalid email." });
	}
	if (pinDigits.length !== 4) {
		return res.status(400).json({ error: "PIN must be 4 digits." });
	}
	const origin = baseUrl.replace(/\/$/, "");
	const adminUrl = `${origin}/auth/v1/admin/users`;
	const password = `${HOOPS_PIN_PASSWORD_PREFIX}${pinDigits}`;
	try {
		const r = await fetch(adminUrl, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Authorization: `Bearer ${serviceKey}`,
				apikey: serviceKey,
			},
			body: JSON.stringify({
				email: emailRaw,
				password,
				email_confirm: true,
			}),
		});
		const j = await r.json().catch(() => ({}));
		if (!r.ok) {
			const code = j?.error_code || j?.code;
			const msg =
				(typeof j?.msg === "string" && j.msg) ||
				(typeof j?.message === "string" && j.message) ||
				(typeof j?.error_description === "string" && j.error_description) ||
				"Registration failed";
			if (
				code === "user_already_exists" ||
				String(msg).toLowerCase().includes("already been registered") ||
				String(msg).toLowerCase().includes("already registered")
			) {
				return res.status(409).json({ error: "That email already has an account — use Sign in instead." });
			}
			return res.status(r.status >= 400 && r.status < 500 ? r.status : 502).json({ error: msg });
		}
		return res.json({ ok: true });
	} catch (e) {
		return res.status(502).json({
			error: e && typeof e.message === "string" ? e.message : "Supabase request failed.",
		});
	}
};

module.exports = {
	basketballOpenRouterChat,
	basketballPublicConfig,
	basketballPinRegister,
};
