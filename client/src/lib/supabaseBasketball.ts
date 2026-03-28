import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { buildApiUrl, determineApiBaseUrl } from "../utils/api";

const trimEnv = (v: string | undefined) => (typeof v === "string" ? v.trim() : "");

const viteUrl = trimEnv(import.meta.env.VITE_BASKETBALL_SUPABASE_URL);
const viteAnon = trimEnv(import.meta.env.VITE_BASKETBALL_SUPABASE_ANON_KEY);

let runtimeUrl = "";
let runtimeAnon = "";
let client: SupabaseClient | null = null;
let configFetchPromise: Promise<boolean> | null = null;
let lastPublicConfigHint: string | null = null;

function effectiveUrl(): string {
	return viteUrl || runtimeUrl;
}

function effectiveAnon(): string {
	return viteAnon || runtimeAnon;
}

/** True when both URL and anon key were inlined at Vite build time. */
export function hasViteBasketballSupabaseConfig(): boolean {
	return Boolean(viteUrl && viteAnon);
}

export function isBasketballSupabaseConfigured(): boolean {
	return Boolean(effectiveUrl() && effectiveAnon());
}

/** Set after a failed `ensureBasketballSupabaseRuntimeConfig` (actionable production hints). */
export function getLastBasketballPublicConfigHint(): string | null {
	return lastPublicConfigHint;
}

type PublicConfigJson = {
	configured?: boolean;
	url?: string;
	anonKey?: string;
	reason?: string;
};

function hintForApiReason(reason: string | undefined): string | null {
	switch (reason) {
		case "missing_anon_key":
			return "Your API responded but BASKETBALL_SUPABASE_ANON_KEY is not set. Add the anon (public) key from Supabase → Project Settings → API, restart the API, and redeploy.";
		case "missing_url":
			return "Your API responded but BASKETBALL_SUPABASE_URL is not set. Add it on the API server and restart.";
		case "missing_url_and_anon":
			return "Your API responded but BASKETBALL_SUPABASE_URL and BASKETBALL_SUPABASE_ANON_KEY are missing on the server.";
		default:
			return null;
	}
}

function hintForNonJsonResponse(): string {
	const base = determineApiBaseUrl();
	if (import.meta.env.PROD && !base) {
		return "The browser requested /api/… on this host and got a non-API page (common on Vercel/Netlify when the API lives elsewhere). Set VITE_API_BASE_URL or VITE_BASKETBALL_API_BASE_URL on the frontend build to your full API origin (e.g. https://your-app.up.railway.app), rebuild, and add this site’s URL to CORS_ORIGINS on the API.";
	}
	return "The public-config URL did not return JSON. Check VITE_API_BASE_URL / VITE_BASKETBALL_API_BASE_URL and that GET /api/labs/basketball/public-config is served by your API.";
}

/**
 * When `VITE_BASKETBALL_*` are missing, loads URL + anon from the API (same server as pin-register).
 * Set `BASKETBALL_SUPABASE_URL` and `BASKETBALL_SUPABASE_ANON_KEY` on the API.
 */
export async function ensureBasketballSupabaseRuntimeConfig(): Promise<boolean> {
	if (viteUrl && viteAnon) return true;
	if (runtimeUrl && runtimeAnon) return true;
	if (!configFetchPromise) {
		lastPublicConfigHint = null;
		configFetchPromise = (async () => {
			try {
				const url = buildApiUrl("/api/labs/basketball/public-config");
				const res = await fetch(url, { credentials: "omit" });
				const ct = (res.headers.get("content-type") || "").toLowerCase();
				if (!ct.includes("application/json")) {
					lastPublicConfigHint = hintForNonJsonResponse();
					return false;
				}
				const j = (await res.json()) as PublicConfigJson;
				if (!res.ok) {
					lastPublicConfigHint = `HTTP ${res.status} from public-config.`;
					return false;
				}
				if (!j?.configured) {
					lastPublicConfigHint = hintForApiReason(j.reason) || "API returned configured: false.";
					return false;
				}
				const u = trimEnv(j.url);
				const k = trimEnv(j.anonKey);
				if (!u || !k) {
					lastPublicConfigHint = "API returned configured: true but url or anonKey was empty.";
					return false;
				}
				runtimeUrl = u;
				runtimeAnon = k;
				client = null;
				return true;
			} catch {
				lastPublicConfigHint =
					import.meta.env.PROD && !determineApiBaseUrl()
						? hintForNonJsonResponse()
						: "Could not reach GET /api/labs/basketball/public-config. Check network, API URL, and CORS_ORIGINS.";
				return false;
			}
		})().finally(() => {
			configFetchPromise = null;
		});
	}
	return configFetchPromise;
}

/**
 * OAuth / magic-link return URL for Hoops. Must appear in Supabase → Authentication → URL configuration → Redirect URLs.
 */
export function getBasketballAuthRedirectUrl(): string | undefined {
	const fromEnv = trimEnv(import.meta.env.VITE_BASKETBALL_AUTH_REDIRECT_URL);
	if (fromEnv) return fromEnv;
	if (typeof window === "undefined") return undefined;
	return `${window.location.origin}${window.location.pathname}`;
}

export function getBasketballSupabase(): SupabaseClient {
	const url = effectiveUrl();
	const key = effectiveAnon();
	if (!url || !key) {
		throw new Error("Basketball Supabase URL or anon key missing.");
	}
	if (!client) {
		client = createClient(url, key, {
			auth: {
				persistSession: true,
				autoRefreshToken: true,
				detectSessionInUrl: true,
				flowType: "pkce",
			},
		});
	}
	return client;
}
