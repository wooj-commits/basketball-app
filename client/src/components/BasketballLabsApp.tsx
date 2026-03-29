import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { Button, Form, Modal, Spinner } from "react-bootstrap";
import type { LucideIcon } from "lucide-react";
import {
	ArrowDown,
	ArrowLeft,
	BarChart3,
	Brain,
	Award,
	Calendar,
	Check,
	ClipboardList,
	ChevronRight,
	Crosshair,
	Dumbbell,
	Flame,
	Home,
	MessageSquare,
	Medal,
	Minus,
	Pencil,
	Plus,
	Sparkles,
	StickyNote,
	Target,
	TrendingUp,
	Trophy,
	UserRound,
	WifiOff,
	X,
	Zap,
} from "lucide-react";
import {
	buildHoopsWinTacticsFromLoggedGames,
	formatHomeImprovementTipsForAiContext,
	pickDailyHoopsImprovementTips,
	type HoopsTipCategoryKey,
} from "../lib/hoopsWinTactics";
import { buildApiUrl, getHoopsApiBaseIssueMessage } from "../utils/api";
import {
	ensureBasketballSupabaseRuntimeConfig,
	getBasketballSupabase,
	getLastBasketballPublicConfigHint,
	hasViteBasketballSupabaseConfig,
	isBasketballSupabaseConfigured,
} from "../lib/supabaseBasketball";
import { formatHoopsAccountLabel, isHoopsPinSessionUser } from "../lib/basketballPinAuth";
import BasketballPinAuth from "./BasketballPinAuth";
import basketballLabsHero from "../assets/basketball-labs-hero.webp";
import clickboardImg from "../assets/clickboard.png";
import { useNavigatorOnline } from "../hooks/useNavigatorOnline";
import {
	appendPendingOp,
	clearHoopsOfflineStorage,
	readGamesSnapshot,
	readPendingOps,
	writeGamesSnapshot,
	writePendingOps,
} from "../lib/hoopsOfflineStorage";

const BASKETBALL_SUPABASE_REQUIRED_MSG =
	"Hoops could not load Supabase settings. Either set VITE_BASKETBALL_SUPABASE_URL and VITE_BASKETBALL_SUPABASE_ANON_KEY for the client build, or set BASKETBALL_SUPABASE_URL, BASKETBALL_SUPABASE_ANON_KEY, and BASKETBALL_SUPABASE_SERVICE_ROLE_KEY on your API (GET /api/labs/basketball/public-config). For static hosting (e.g. Vercel) with a separate API, set VITE_API_BASE_URL or VITE_BASKETBALL_API_BASE_URL to the API origin on the frontend build, and add this site to CORS_ORIGINS on the server. Run server/migrations/basketball_hoops_supabase.sql, enable Email (Auth → Providers), and restart the API (see server/.env.example).";

/** OpenRouter free model for basketball coach chat — https://openrouter.ai/arcee-ai/trinity-mini:free */
const BASKETBALL_COACH_OPENROUTER_MODEL = "arcee-ai/trinity-mini:free";

export type BasketballGameStat = {
	id: string;
	date: string;
	/** Final score — user's team; null if not entered. */
	myTeamScore: number | null;
	/** Final score — opponent; null if not entered. */
	opponentScore: number | null;
	points: number;
	rebounds: number;
	assists: number;
	steals: number;
	blocks: number;
	turnovers: number;
	minutes: number;
	/** Field goals made (SM). */
	shotsMade: number;
	/** Field goals attempted (SA). */
	shotsAttempted: number;
	/** Three-pointers made (3PM). */
	threesMade: number;
	/** Three-pointers attempted (3PA). */
	threesAttempted: number;
	/** Free throws made (FTM). */
	freeThrowsMade: number;
	/** Free throws attempted (FTA). */
	freeThrowsAttempted: number;
	teammates: string;
	notes: string;
	result: "" | "W" | "L";
};

const randomUuid = () => {
	if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
	return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
		const r = (Math.random() * 16) | 0;
		const v = c === "x" ? r : (r & 0x3) | 0x8;
		return v.toString(16);
	});
};

function numField(raw: Record<string, unknown>, key: string): number {
	const v = raw[key];
	return typeof v === "number" && !Number.isNaN(v) ? v : Number(v) || 0;
}

function numFieldAlt(raw: Record<string, unknown>, camel: string, snake: string): number {
	const v = raw[camel] ?? raw[snake];
	if (v === undefined || v === null || v === "") return 0;
	return typeof v === "number" && !Number.isNaN(v) ? v : Number(v) || 0;
}

function optionalNonNegScore(raw: Record<string, unknown>, camel: string, snake: string): number | null {
	const v = raw[camel] ?? raw[snake];
	if (v === null || v === undefined || v === "") return null;
	const n = typeof v === "number" && !Number.isNaN(v) ? v : Number(v);
	if (!Number.isFinite(n) || n < 0) return null;
	return Math.min(999, Math.floor(n));
}

function optionalScoreInputValue(v: number | null): string {
	return v === null ? "" : String(v);
}

/** Non-negative integers only; empty field → null (no “0” placeholder in UI). */
function onOptionalScoreInputChange(setter: (n: number | null) => void) {
	return (e: React.ChangeEvent<HTMLInputElement>) => {
		const digits = e.target.value.replace(/\D/g, "");
		if (digits === "") {
			setter(null);
			return;
		}
		const n = parseInt(digits, 10);
		if (Number.isNaN(n)) {
			setter(null);
			return;
		}
		setter(Math.min(999, n));
	};
}

function nonNegIntNullableInputValue(v: number | null): string {
	return v === null ? "" : String(v);
}

function onNonNegIntNullableChange(setter: React.Dispatch<React.SetStateAction<number | null>>) {
	return (e: React.ChangeEvent<HTMLInputElement>) => {
		const digits = e.target.value.replace(/\D/g, "");
		if (digits === "") {
			setter(null);
			return;
		}
		const n = parseInt(digits, 10);
		if (Number.isNaN(n)) {
			setter(null);
			return;
		}
		setter(Math.min(999, Math.max(0, n)));
	};
}

function onNonNegIntChange(setter: React.Dispatch<React.SetStateAction<number>>) {
	return (e: React.ChangeEvent<HTMLInputElement>) => {
		const digits = e.target.value.replace(/\D/g, "");
		if (digits === "") {
			setter(0);
			return;
		}
		const n = parseInt(digits, 10);
		if (Number.isNaN(n)) {
			setter(0);
			return;
		}
		setter(Math.min(999, Math.max(0, n)));
	};
}

/** Final score for list cards: `72-68` style; missing sides shown as 0. */
function formatFinalScoreHyphen(g: BasketballGameStat): string {
	const a = g.myTeamScore ?? 0;
	const b = g.opponentScore ?? 0;
	return `${a}-${b}`;
}

/** Non-empty teammate names from stored string (newline slots or legacy comma-separated). */
function teammateNamesList(raw: string): string[] {
	const t = (raw ?? "").trim();
	if (!t) return [];
	if (t.includes("\n")) return t.split("\n").map((s) => s.trim()).filter(Boolean);
	if (t.includes(",")) return t.split(",").map((s) => s.trim()).filter(Boolean);
	return [t];
}

/** e.g. `A, B and C` (Oxford-style comma before *and* when 3+). */
function formatNamesCommaAnd(names: string[]): string {
	if (names.length === 0) return "";
	if (names.length === 1) return names[0];
	if (names.length === 2) return `${names[0]} and ${names[1]}`;
	return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Roster line: named teammates + count in brackets (total includes you). */
function formatPlayersRosterLine(raw: string, totalIncludingYou: number): string {
	const names = teammateNamesList(raw);
	const roster = names.length === 0 ? "You" : formatNamesCommaAnd(names);
	return `${roster} (${totalIncludingYou})`;
}

/** Game row chip: `Fri, Mar 27` from stored `YYYY-MM-DD` (calendar local; no year). */
function formatGameCardDisplayDate(isoDate: string): string {
	const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
	if (!m) return isoDate;
	const y = Number(m[1]);
	const mo = Number(m[2]) - 1;
	const dayNum = Number(m[3]);
	const dt = new Date(y, mo, dayNum);
	if (Number.isNaN(dt.getTime())) return isoDate;
	const weekday = dt.toLocaleDateString("en-US", { weekday: "short" });
	const month = dt.toLocaleDateString("en-US", { month: "short" });
	return `${weekday}, ${month} ${dayNum}`;
}

function parseGameRecord(raw: unknown): BasketballGameStat | null {
	if (!raw || typeof raw !== "object") return null;
	const o = raw as Record<string, unknown>;
	const dateRaw = o.date ?? o.game_date;
	const date =
		typeof dateRaw === "string" && dateRaw.length >= 10
			? dateRaw.slice(0, 10)
			: typeof dateRaw === "string"
				? dateRaw
				: "";
	if (!date) return null;
	const id = typeof o.id === "string" && o.id ? o.id : randomUuid();
	const r = o.result;
	const result = r === "W" || r === "L" ? r : "";
	return {
		id,
		date,
		myTeamScore: optionalNonNegScore(o, "myTeamScore", "my_team_score"),
		opponentScore: optionalNonNegScore(o, "opponentScore", "opponent_score"),
		points: numField(o, "points"),
		rebounds: numField(o, "rebounds"),
		assists: numField(o, "assists"),
		steals: numField(o, "steals"),
		blocks: numField(o, "blocks"),
		turnovers: numField(o, "turnovers"),
		minutes: numField(o, "minutes"),
		shotsMade: numFieldAlt(o, "shotsMade", "shots_made"),
		shotsAttempted: numFieldAlt(o, "shotsAttempted", "shots_attempted"),
		threesMade: numFieldAlt(o, "threesMade", "threes_made"),
		threesAttempted: numFieldAlt(o, "threesAttempted", "threes_attempted"),
		freeThrowsMade: numFieldAlt(o, "freeThrowsMade", "free_throws_made"),
		freeThrowsAttempted: numFieldAlt(o, "freeThrowsAttempted", "free_throws_attempted"),
		teammates: typeof o.teammates === "string" ? o.teammates : "",
		notes: typeof o.notes === "string" ? o.notes : "",
		result,
	};
}

function gameToRow(game: BasketballGameStat, userId: string): Record<string, unknown> {
	return {
		id: game.id,
		user_id: userId,
		game_date: game.date,
		my_team_score: game.myTeamScore,
		opponent_score: game.opponentScore,
		points: game.points,
		rebounds: game.rebounds,
		assists: game.assists,
		steals: game.steals,
		blocks: game.blocks,
		turnovers: game.turnovers,
		minutes: game.minutes,
		shots_made: game.shotsMade,
		shots_attempted: game.shotsAttempted,
		threes_made: game.threesMade,
		threes_attempted: game.threesAttempted,
		free_throws_made: game.freeThrowsMade,
		free_throws_attempted: game.freeThrowsAttempted,
		teammates: game.teammates,
		notes: game.notes,
		result: game.result,
	};
}

function rowToGame(row: Record<string, unknown>): BasketballGameStat | null {
	return parseGameRecord(row);
}

/** `null` = no snapshot on device; `[]` = valid empty cache. */
function gamesFromSnapshotForUser(userId: string): BasketballGameStat[] | null {
	const raw = readGamesSnapshot(userId);
	if (raw === null) return null;
	return raw.map(parseGameRecord).filter((g): g is BasketballGameStat => g !== null);
}

/** `YYYY-MM` from ISO date string, or a fallback key for sorting/grouping. */
function monthYearKeyFromIsoDate(date: string): string {
	const m = /^(\d{4})-(\d{2})/.exec(date.trim());
	if (m) return `${m[1]}-${m[2]}`;
	return date.trim() || "unknown";
}

function formatMonthYearHeading(monthKey: string): string {
	const m = /^(\d{4})-(\d{2})$/.exec(monthKey);
	if (!m) return monthKey;
	const y = Number(m[1]);
	const mo = Number(m[2]);
	if (mo < 1 || mo > 12) return monthKey;
	const d = new Date(y, mo - 1, 1);
	try {
		return d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
	} catch {
		return monthKey;
	}
}

type HoopsGameMonthGroup = { monthKey: string; label: string; games: BasketballGameStat[] };

function groupGamesByMonthYear(games: BasketballGameStat[]): HoopsGameMonthGroup[] {
	const sorted = [...games].sort((a, b) => b.date.localeCompare(a.date));
	const groups: HoopsGameMonthGroup[] = [];
	for (const g of sorted) {
		const monthKey = monthYearKeyFromIsoDate(g.date);
		const last = groups[groups.length - 1];
		if (last && last.monthKey === monthKey) last.games.push(g);
		else groups.push({ monthKey, label: formatMonthYearHeading(monthKey), games: [g] });
	}
	return groups;
}

/** Split stored teammates string into one value per row (newline = slot boundary). Legacy single-line stays one row. */
function parseTeammatesToValues(raw: string): string[] {
	const t = raw ?? "";
	if (!t) return [""];
	if (t.includes("\n")) return t.split("\n");
	return [t];
}

function persistedTeammatesFromSlots(rows: { value: string }[]): string {
	const joined = rows.map((r) => r.value).join("\n");
	return joined.trim() ? joined : "";
}

type TeammateSlotRow = { id: string; value: string };

function teammateSlotRowsFromString(raw: string): TeammateSlotRow[] {
	return parseTeammatesToValues(raw).map((value) => ({ id: randomUuid(), value }));
}

/** You + each named teammate (newline slots; legacy comma-separated single line). */
function teammateCountIncludingSelf(raw: string): number {
	const t = (raw ?? "").trim();
	if (!t) return 1;
	if (t.includes("\n")) {
		const named = t.split("\n").filter((s) => s.trim()).length;
		return Math.max(1, 1 + named);
	}
	if (t.includes(",")) {
		const named = t.split(",").map((s) => s.trim()).filter(Boolean).length;
		return Math.max(1, 1 + named);
	}
	return 2;
}

/**
 * Full `{ version, games }` payload for the coach API (same shape as browser export / JSON file).
 * Newest games first so the model sees recent history at the start of the array.
 */
function formatPlayerLogJsonForAiContext(games: BasketballGameStat[]): string {
	if (!games.length) {
		return [
			"The user has no games logged in this app yet.",
			'Empty history JSON: {"version":1,"games":[]}',
		].join("\n\n");
	}
	const sorted = [...games].sort((a, b) => b.date.localeCompare(a.date));
	const doc = { version: 1 as const, games: sorted };
	return [
		"The following JSON is the user's complete game history from this device (export format: version + games).",
		"Before answering, use it for trends, specific games, box scores, teammates (teammates field), notes, and results. Do not invent games or stats that are not in this JSON.",
		JSON.stringify(doc),
	].join("\n\n");
}

/** Hoops AI–style dark surfaces (see https://hoopsai-r9jhvcgb.manus.space/) */
const HOOPS_ACCENT = "#fb923c";
const HOOPS_PAGE_BG = "#0A0A0B";

/** New game top hero only — dark burgundy → transparent (page bg shows below). */
const NEW_GAME_HERO_GRADIENT =
	"linear-gradient(180deg, #3a1820 0%, #241018 38%, #160c10 62%, rgba(12, 6, 9, 0.75) 82%, transparent 100%)";

/** Reference home screen palette (hero, stat neon accents). */
const HOME_CARD = "#121418";
const HOME_RED = "#FF3B5C";
const HOME_YELLOW = "#FFD60A";
const HOME_GREEN = "#34C759";
const HOME_BLUE = "#007AFF";

/** Primary red CTA (matches home “New game” button). */
const HOOPS_PRIMARY_RED_GRADIENT =
	"linear-gradient(135deg, #F04B4B 0%, #D4243A 48%, #B50020 100%)";

/** Win / Lose — 135° gradients like the home “New game” CTA; Lose anchors on app `HOME_RED`. */
const HOOPS_RESULT_WIN_GRADIENT_ON = `linear-gradient(135deg, #7bed9a 0%, ${HOME_GREEN} 46%, #168a32 100%)`;
const HOOPS_RESULT_WIN_GRADIENT_OFF =
	"linear-gradient(135deg, rgba(126,237,154,0.22) 0%, rgba(52,199,89,0.12) 50%, rgba(22,138,48,0.22) 100%)";
const HOOPS_RESULT_LOSE_GRADIENT_ON = `linear-gradient(135deg, #ff7a90 0%, ${HOME_RED} 46%, #b81838 100%)`;
const HOOPS_RESULT_LOSE_GRADIENT_OFF =
	"linear-gradient(135deg, rgba(255,122,144,0.22) 0%, rgba(255,59,92,0.12) 50%, rgba(184,24,56,0.22) 100%)";

/** Recent games strip on home (reference UI). */
const HOOPS_RECENT_LIST_LINK = "#F03E3E";

/** Bottom bar (matches reference: coral active, grey inactive, near-black bar). */
const NAV_CORAL = "#FF4B55";
const NAV_INACTIVE = "#717171";
const NAV_BAR_BG = "#05070A";

/** Hero art (bundled asset; same image previously loaded from Hoops AI CloudFront). */
const HOOPS_HERO_IMAGE_SRC = basketballLabsHero;

const hoopsCard = (mb = "0.75rem"): React.CSSProperties => ({
	background: "rgba(30, 41, 59, 0.78)",
	backdropFilter: "blur(16px)",
	WebkitBackdropFilter: "blur(16px)",
	border: "1px solid rgba(248, 250, 252, 0.08)",
	borderRadius: 18,
	boxShadow: "0 12px 40px rgba(0,0,0,0.45)",
	padding: "1rem",
	marginBottom: mb,
	color: "#e2e8f0",
});

const inputHoops: React.CSSProperties = {
	backgroundColor: "rgba(15, 23, 42, 0.65)",
	color: "#f8fafc",
	borderColor: "rgba(148, 163, 184, 0.28)",
	borderRadius: 12,
};

/** New game screen: no card chrome; inputs sit flush without borders. */
const inputHoopsNewGame: React.CSSProperties = {
	backgroundColor: "rgba(255, 255, 255, 0.06)",
	color: "#f8fafc",
	border: "none",
	borderRadius: 10,
	boxShadow: "none",
};

/** Open native date picker on full-field click (guarded for browsers without showPicker). */
function openNativeDatePicker(input: HTMLInputElement) {
	if (typeof input.showPicker === "function") {
		try {
			input.showPicker();
		} catch {
			input.focus();
		}
	} else {
		input.focus();
	}
}

type HoopsFieldChromeProps = {
	label: string;
	htmlFor?: string;
	/** Left column shows calendar icon instead of “DATE” (requires htmlFor). */
	useCalendarIcon?: boolean;
	/** Wider fixed column for long labels (e.g. Played with). */
	wideLabel?: boolean;
	modal?: boolean;
	stat?: boolean;
	multiline?: boolean;
	className?: string;
	children: React.ReactNode;
};

/** Single pill field: label | divider | control (matches compact dark stat inputs). */
function HoopsFieldChrome({
	label,
	htmlFor,
	useCalendarIcon,
	wideLabel,
	modal,
	stat,
	multiline,
	className = "",
	children,
}: HoopsFieldChromeProps) {
	const rootClass = [
		"hoops-field-chrome",
		modal && "hoops-field-chrome--modal",
		stat && "hoops-field-chrome--stat",
		multiline && "hoops-field-chrome--multiline",
		className,
	]
		.filter(Boolean)
		.join(" ");

	const labelClass = [
		"hoops-field-chrome-label",
		wideLabel && "hoops-field-chrome-label--wide",
		useCalendarIcon && "hoops-field-chrome-label--icon",
	]
		.filter(Boolean)
		.join(" ");

	const labelNode =
		htmlFor && useCalendarIcon ? (
			<Form.Label htmlFor={htmlFor} className={`${labelClass} mb-0`}>
				<span className="visually-hidden">{label}</span>
				<Calendar size={20} strokeWidth={2} color="#94a3b8" aria-hidden />
			</Form.Label>
		) : htmlFor ? (
			<Form.Label htmlFor={htmlFor} className={`${labelClass} mb-0`}>
				{label}
			</Form.Label>
		) : (
			<span className={labelClass}>{label}</span>
		);

	return (
		<div className={rootClass}>
			{labelNode}
			<span className="hoops-field-chrome-divider" aria-hidden />
			{children}
		</div>
	);
}

/** Matches home New Game CTA gradient (#F04B4B → #B50020), translucent for chip fills. */
const HOOPS_NEW_GAME_CHIP_RED_FROST =
	"linear-gradient(135deg, rgba(240, 75, 75, 0.52) 0%, rgba(212, 36, 58, 0.44) 48%, rgba(181, 0, 32, 0.5) 100%)";

/** Frosted + chip — `onCta`: light frost on red gradient button; `onDark`: same red family on dark UI. */
function HoopsNewGamePlusChip({
	style,
	surface = "onCta",
}: {
	style?: React.CSSProperties;
	surface?: "onCta" | "onDark";
}) {
	const background = surface === "onDark" ? HOOPS_NEW_GAME_CHIP_RED_FROST : "rgba(255, 255, 255, 0.2)";
	return (
		<div
			style={{
				width: 42,
				height: 42,
				borderRadius: 12,
				background,
				backdropFilter: "blur(10px)",
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				flexShrink: 0,
				boxShadow: surface === "onDark" ? "0 2px 12px rgba(181, 0, 32, 0.35)" : undefined,
				border: surface === "onDark" ? "1px solid rgba(255, 200, 200, 0.18)" : undefined,
				...style,
			}}
		>
			<Plus size={24} strokeWidth={2.6} color="#ffffff" aria-hidden />
		</div>
	);
}

function HoopsResultPick({
	value,
	onChange,
	className = "",
}: {
	value: "W" | "L";
	onChange: (next: "W" | "L") => void;
	className?: string;
}) {
	const btnBase: React.CSSProperties = {
		flex: 1,
		borderRadius: 18,
		padding: "12px 10px",
		display: "flex",
		flexDirection: "column",
		alignItems: "center",
		justifyContent: "center",
		gap: 6,
		minHeight: 76,
		fontWeight: 700,
		fontSize: "1rem",
		letterSpacing: "0.02em",
		border: "none",
		cursor: "pointer",
		transition: "box-shadow 0.2s ease, transform 0.15s ease",
		lineHeight: 1.1,
	};

	return (
		<div className={`d-flex gap-2 ${className}`.trim()}>
			<button
				type="button"
				aria-pressed={value === "W"}
				aria-label="Win"
				onClick={() => onChange("W")}
				style={{
					...btnBase,
					background: value === "W" ? HOOPS_RESULT_WIN_GRADIENT_ON : HOOPS_RESULT_WIN_GRADIENT_OFF,
					color: value === "W" ? "#052e16" : "#86efac",
					boxShadow:
						value === "W"
							? "0 8px 24px rgba(52, 199, 89, 0.4)"
							: "inset 0 0 0 1px rgba(52, 199, 89, 0.38)",
				}}
			>
				<Check size={22} strokeWidth={2.75} color="currentColor" aria-hidden />
				<span>Win</span>
			</button>
			<button
				type="button"
				aria-pressed={value === "L"}
				aria-label="Lose"
				onClick={() => onChange("L")}
				style={{
					...btnBase,
					background: value === "L" ? HOOPS_RESULT_LOSE_GRADIENT_ON : HOOPS_RESULT_LOSE_GRADIENT_OFF,
					color: value === "L" ? "#ffffff" : "#fecaca",
					boxShadow:
						value === "L"
							? "0 8px 24px rgba(255, 59, 92, 0.4)"
							: "inset 0 0 0 1px rgba(255, 59, 92, 0.4)",
				}}
			>
				<X size={22} strokeWidth={2.75} color="currentColor" aria-hidden />
				<span>Lose</span>
			</button>
		</div>
	);
}

/** Matches shell top padding — hero uses negative margin to sit flush when no alert above. */
const HOOPS_SHELL_PAD_TOP = "0.65rem";

/** New game: extra horizontal inset for title + form; gradient row breaks out with matching negative margins. */
const HOOPS_NEW_GAME_CONTENT_PAD_X = "2.1rem";

/** Condensed display headline (see Hoops AI hero). Bebas Neue loaded in index.html. */
const HOOPS_HERO_DISPLAY_FONT = '"Bebas Neue", Impact, "Arial Narrow", sans-serif';
const HOOPS_HERO_UI_FONT = 'Inter, system-ui, -apple-system, sans-serif';

const shellStyle: React.CSSProperties = {
	maxWidth: 440,
	margin: "0 auto",
	padding: `${HOOPS_SHELL_PAD_TOP} 0.75rem calc(5.75rem + env(safe-area-inset-bottom, 0px))`,
	minHeight: "100dvh",
	boxSizing: "border-box",
	transition: "padding 0.58s cubic-bezier(0, 0, 0.2, 1)",
};

type HoopsTab = "home" | "new-game" | "games" | "coach" | "profile";

/** Main shell scrolls with the window; reset after tab changes / bottom-nav taps (incl. same tab). */
function scrollHoopsShellToTop() {
	if (typeof window === "undefined") return;
	window.scrollTo({ top: 0, left: 0, behavior: "auto" });
	document.documentElement.scrollTop = 0;
	document.body.scrollTop = 0;
}

/** Empty-state graphic size (Home + Game History) — matches prior red orb footprint. */
const HOOPS_EMPTY_BALL_SCALE = 0.8;
const HOOPS_EMPTY_OUTER_PX = Math.round(128 * HOOPS_EMPTY_BALL_SCALE);
const HOOPS_EMPTY_GRAPHIC_GAP_BELOW = Math.round(22 * HOOPS_EMPTY_BALL_SCALE);

/** Empty game list — Game History tab and Home “Last 3 games”. */
function HoopsGameHistoryEmptyState({ className = "mb-3" }: { className?: string } = {}) {
	return (
		<div className={`d-flex flex-column align-items-center text-center ${className}`.trim()}>
			<div
				style={{
					width: HOOPS_EMPTY_OUTER_PX,
					height: HOOPS_EMPTY_OUTER_PX,
					marginBottom: HOOPS_EMPTY_GRAPHIC_GAP_BELOW,
					flexShrink: 0,
					display: "flex",
					alignItems: "center",
					justifyContent: "center",
				}}
			>
				<img
					src={clickboardImg}
					alt=""
					width={HOOPS_EMPTY_OUTER_PX}
					height={HOOPS_EMPTY_OUTER_PX}
					decoding="async"
					draggable={false}
					style={{
						display: "block",
						width: HOOPS_EMPTY_OUTER_PX,
						height: HOOPS_EMPTY_OUTER_PX,
						objectFit: "contain",
						filter: "drop-shadow(0 10px 28px rgba(0,0,0,0.45))",
					}}
				/>
			</div>
			<h3
				className="mb-2"
				style={{
					fontSize: "1.28rem",
					fontWeight: 800,
					color: "#ffffff",
					margin: 0,
					lineHeight: 1.2,
					letterSpacing: "-0.02em",
				}}
			>
				No games yet
			</h3>
			<p className="small mb-0 px-1" style={{ color: "#94a3b8", maxWidth: 300, lineHeight: 1.55 }}>
				Start a new game to track your stats
			</p>
		</div>
	);
}

const homePanelStyle: React.CSSProperties = {
	background: HOME_CARD,
	borderRadius: 16,
	padding: "0.9rem",
	marginBottom: "0.75rem",
	border: "1px solid rgba(255,255,255,0.06)",
};

/** Single game row — matches list cards (not the old shared list panel). */
const gameEntryCardStyle: React.CSSProperties = {
	background: HOME_CARD,
	borderRadius: 16,
	padding: "14px 16px",
	border: "1px solid rgba(255,255,255,0.08)",
	boxSizing: "border-box",
};

/** Section title above grouped lists (game month headers, coach blocks). */
const hoopsListSectionHeadingStyle: React.CSSProperties = {
	fontFamily: HOOPS_HERO_UI_FONT,
	fontSize: "0.65rem",
	fontWeight: 600,
	color: "#94a3b8",
	margin: "0 0 6.5px 0",
	letterSpacing: "0.039em",
	textTransform: "uppercase",
	display: "flex",
	alignItems: "center",
	gap: 5.2,
};

/** Escape HTML, render `**bold**` as <strong>, newlines as <br /> (models often return Markdown-lite). */
function hoopsCoachRichTextHtml(raw: string): string {
	const esc = (s: string) =>
		s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
	const parts = raw.split(/(\*\*[\s\S]*?\*\*)/g);
	return parts
		.map((part) => {
			const m = /^\*\*([\s\S]*?)\*\*$/.exec(part);
			if (m) return `<strong>${esc(m[1])}</strong>`;
			return esc(part).replace(/\n/g, "<br />");
		})
		.join("");
}

/** Row exit animation length; keep in sync with `.hoops-game-row` transitions in App.css (~380ms + buffer). */
const REMOVE_GAME_ANIM_MS = 420;

/** Final score on game cards (history / home), tabular headline scale. */
const HOOPS_CARD_SCORE_FONT_GAME_HISTORY = "1.594rem";
const HOOPS_CARD_SCORE_FONT_HOME = "1.5rem";

function gameResultColor(result: BasketballGameStat["result"]): string {
	if (result === "W") return HOME_GREEN;
	if (result === "L") return HOME_RED;
	return "rgba(226, 232, 240, 0.45)";
}

function SeasonFlameBadge() {
	return (
		<span
			style={{
				display: "inline-flex",
				alignItems: "center",
				justifyContent: "center",
				width: 22,
				height: 22,
				borderRadius: "50%",
				background: HOME_RED,
				marginRight: 8,
				flexShrink: 0,
			}}
			aria-hidden
		>
			<Flame size={13} color="#ffffff" fill="#ffffff" strokeWidth={2} />
		</span>
	);
}

function HomeStatCell({
	Icon: StatIcon,
	label,
	value,
	iconColor,
	valueColor,
}: {
	Icon: LucideIcon;
	label: string;
	value: string | number;
	iconColor: string;
	valueColor: string;
}) {
	return (
		<div
			style={{
				background: "rgba(255,255,255,0.04)",
				borderRadius: 14,
				padding: "12px 8px",
				textAlign: "center",
				border: "1px solid rgba(255,255,255,0.05)",
			}}
		>
			<div className="d-flex justify-content-center mb-1">
				<StatIcon size={20} strokeWidth={2.2} color={iconColor} aria-hidden />
			</div>
			<div
				style={{
					fontSize: "0.58rem",
					fontWeight: 800,
					letterSpacing: "0.07em",
					color: "#9ca3af",
					textTransform: "uppercase",
					marginBottom: 4,
				}}
			>
				{label}
			</div>
			<div style={{ fontSize: "1.28rem", fontWeight: 800, color: valueColor, lineHeight: 1.1 }}>{value}</div>
		</div>
	);
}

type ChatTurn = { role: "user" | "assistant"; content: string };

function computeSeasonStats(games: BasketballGameStat[]) {
	const n = games.length;
	if (n === 0) {
		return { record: "0-0", avgPts: 0, winStreak: 0, bestScore: 0 };
	}
	let wins = 0;
	let losses = 0;
	for (const g of games) {
		if (g.result === "W") wins++;
		else if (g.result === "L") losses++;
	}
	const avgPts = games.reduce((s, g) => s + g.points, 0) / n;
	const bestScore = Math.max(...games.map((g) => g.points));
	const sortedDesc = [...games].sort((a, b) => b.date.localeCompare(a.date));
	let winStreak = 0;
	for (const g of sortedDesc) {
		if (g.result === "W") winStreak++;
		else break;
	}
	return { record: `${wins}-${losses}`, avgPts, winStreak, bestScore };
}

type ProfileAggregates = {
	wins: number;
	losses: number;
	decided: number;
	winRatePct: number;
	avgPts: number;
	avgReb: number;
	avgAst: number;
	avgStl: number;
	avgBlk: number;
	totalPoints: number;
	fgPct: number | null;
	threePct: number | null;
	ftPct: number | null;
	mostPts: number;
	mostReb: number;
	mostAst: number;
	mostStl: number;
	mostBlk: number;
	biggestWinMargin: number;
};

function computeProfileAggregates(games: BasketballGameStat[]): ProfileAggregates {
	const empty: ProfileAggregates = {
		wins: 0,
		losses: 0,
		decided: 0,
		winRatePct: 0,
		avgPts: 0,
		avgReb: 0,
		avgAst: 0,
		avgStl: 0,
		avgBlk: 0,
		totalPoints: 0,
		fgPct: null,
		threePct: null,
		ftPct: null,
		mostPts: 0,
		mostReb: 0,
		mostAst: 0,
		mostStl: 0,
		mostBlk: 0,
		biggestWinMargin: 0,
	};
	const n = games.length;
	if (n === 0) return empty;

	let wins = 0;
	let losses = 0;
	for (const g of games) {
		if (g.result === "W") wins++;
		else if (g.result === "L") losses++;
	}
	const decided = wins + losses;
	const winRatePct = decided > 0 ? Math.round((100 * wins) / decided) : 0;

	let totalPoints = 0;
	let totalReb = 0;
	let totalAst = 0;
	let totalStl = 0;
	let totalBlk = 0;
	let totalShotsMade = 0;
	let totalShotsAttempted = 0;
	let totalThreesMade = 0;
	let totalThreesAttempted = 0;
	let totalFreeThrowsMade = 0;
	let totalFreeThrowsAttempted = 0;
	let mostPts = 0;
	let mostReb = 0;
	let mostAst = 0;
	let mostStl = 0;
	let mostBlk = 0;
	let biggestWinMargin = 0;

	for (const g of games) {
		totalPoints += g.points;
		totalReb += g.rebounds;
		totalAst += g.assists;
		totalStl += g.steals;
		totalBlk += g.blocks;
		totalShotsMade += g.shotsMade;
		totalShotsAttempted += g.shotsAttempted;
		totalThreesMade += g.threesMade;
		totalThreesAttempted += g.threesAttempted;
		totalFreeThrowsMade += g.freeThrowsMade ?? 0;
		totalFreeThrowsAttempted += g.freeThrowsAttempted ?? 0;
		mostPts = Math.max(mostPts, g.points);
		mostReb = Math.max(mostReb, g.rebounds);
		mostAst = Math.max(mostAst, g.assists);
		mostStl = Math.max(mostStl, g.steals);
		mostBlk = Math.max(mostBlk, g.blocks);
		if (
			g.myTeamScore !== null &&
			g.opponentScore !== null &&
			g.myTeamScore > g.opponentScore
		) {
			const m = g.myTeamScore - g.opponentScore;
			if (m > biggestWinMargin) biggestWinMargin = m;
		}
	}

	const fgPct =
		totalShotsAttempted > 0 ? (100 * totalShotsMade) / totalShotsAttempted : null;
	const threePct =
		totalThreesAttempted > 0 ? (100 * totalThreesMade) / totalThreesAttempted : null;
	const ftPct =
		totalFreeThrowsAttempted > 0
			? (100 * totalFreeThrowsMade) / totalFreeThrowsAttempted
			: null;

	return {
		wins,
		losses,
		decided,
		winRatePct,
		avgPts: totalPoints / n,
		avgReb: totalReb / n,
		avgAst: totalAst / n,
		avgStl: totalStl / n,
		avgBlk: totalBlk / n,
		totalPoints,
		fgPct,
		threePct,
		ftPct,
		mostPts,
		mostReb,
		mostAst,
		mostStl,
		mostBlk,
		biggestWinMargin,
	};
}

/** Home “AI Coach insight” card swaps to improvement tips after this many logged games. */
const HOOPS_AI_COACH_HOME_UNLOCK_GAMES = 10;

/** Suggestion cards — amber accent vs muted (reference UI). */
const HOOPS_TIP_AMBER = "#FFB800";

function hoopsTipIconForCategory(key: HoopsTipCategoryKey): LucideIcon {
	switch (key) {
		case "offense":
			return Zap;
		case "defense":
			return TrendingUp;
		case "strength":
			return Dumbbell;
		case "conditioning":
			return Flame;
		default:
			return Brain;
	}
}

const PROFILE_RECORD_ICON_BOX: React.CSSProperties = {
	width: 36,
	height: 36,
	borderRadius: 10,
	background: "rgba(127, 29, 29, 0.42)",
	border: "1px solid rgba(248, 113, 113, 0.18)",
	display: "flex",
	alignItems: "center",
	justifyContent: "center",
	flexShrink: 0,
};

function ProfileSummaryBar({
	wins,
	losses,
	winRatePct,
}: {
	wins: number;
	losses: number;
	winRatePct: number;
}) {
	const col = (label: string, value: string | number, valueColor: string) => (
		<div className="flex-grow-1 text-center" style={{ minWidth: 0 }}>
			<div style={{ fontSize: "1.45rem", fontWeight: 800, color: valueColor, lineHeight: 1.1 }}>{value}</div>
			<div
				style={{
					fontSize: "0.58rem",
					fontWeight: 800,
					letterSpacing: "0.08em",
					color: "#94a3b8",
					textTransform: "uppercase",
					marginTop: 4,
				}}
			>
				{label}
			</div>
		</div>
	);
	return (
		<div
			className="d-flex align-items-stretch"
			style={{
				...hoopsCard("0"),
				padding: "1rem 0.75rem",
				marginBottom: 0,
			}}
		>
			{col("Wins", wins, "#f8fafc")}
			{col("Losses", losses, "#f8fafc")}
			{col("Win rate", `${winRatePct}%`, NAV_CORAL)}
		</div>
	);
}

function ProfileSeasonAvgTile({
	label,
	value,
	valueColor,
}: {
	label: string;
	value: string | number;
	valueColor: string;
}) {
	return (
		<div
			className="d-flex flex-column"
			style={{
				background: "rgba(255,255,255,0.04)",
				borderRadius: 14,
				padding: "12px 14px",
				minHeight: 78,
				border: "1px solid rgba(255,255,255,0.06)",
				justifyContent: "space-between",
			}}
		>
			<div
				style={{
					fontSize: "0.58rem",
					fontWeight: 800,
					letterSpacing: "0.07em",
					color: "#9ca3af",
					textTransform: "uppercase",
				}}
			>
				{label}
			</div>
			<div style={{ fontSize: "1.32rem", fontWeight: 800, color: valueColor, lineHeight: 1.1 }}>{value}</div>
		</div>
	);
}

function ProfileShootingRing({
	label,
	pct,
	strokeColor,
}: {
	label: string;
	pct: number | null;
	strokeColor: string;
}) {
	const size = 76;
	const sw = 5.5;
	const r = (size - sw) / 2 - 1;
	const c = 2 * Math.PI * r;
	const showPct = pct !== null && Number.isFinite(pct);
	const clamped = showPct ? Math.min(100, Math.max(0, pct)) : 0;
	const dash = (clamped / 100) * c;
	return (
		<div className="d-flex flex-column align-items-center" style={{ flex: "1 1 0", minWidth: 0 }}>
			<div style={{ position: "relative", width: size, height: size }}>
				<svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
					<circle
						cx={size / 2}
						cy={size / 2}
						r={r}
						fill="none"
						stroke="rgba(148,163,184,0.2)"
						strokeWidth={sw}
					/>
					{showPct ? (
						<circle
							cx={size / 2}
							cy={size / 2}
							r={r}
							fill="none"
							stroke={strokeColor}
							strokeWidth={sw}
							strokeDasharray={`${dash} ${c}`}
							strokeLinecap="round"
							transform={`rotate(-90 ${size / 2} ${size / 2})`}
						/>
					) : null}
				</svg>
				<div
					className="position-absolute top-50 start-50 translate-middle"
					style={{
						fontSize: "0.78rem",
						fontWeight: 800,
						color: showPct ? "#f8fafc" : "#64748b",
						textAlign: "center",
						pointerEvents: "none",
					}}
				>
					{showPct ? `${Math.round(clamped)}%` : "—"}
				</div>
			</div>
			<div
				style={{
					fontSize: "0.58rem",
					fontWeight: 700,
					letterSpacing: "0.06em",
					color: "#94a3b8",
					textTransform: "uppercase",
					marginTop: 8,
					textAlign: "center",
				}}
			>
				{label}
			</div>
		</div>
	);
}

function ProfilePersonalRecordRow({
	Icon: RowIcon,
	label,
	value,
	iconColor,
}: {
	Icon: LucideIcon;
	label: string;
	value: string | number;
	iconColor: string;
}) {
	return (
		<div className="d-flex align-items-center gap-3" style={{ padding: "12px 4px" }}>
			<div style={PROFILE_RECORD_ICON_BOX}>
				<RowIcon size={18} strokeWidth={2.2} color={iconColor} aria-hidden />
			</div>
			<div className="flex-grow-1 small" style={{ color: "#e2e8f0", fontWeight: 600 }}>
				{label}
			</div>
			<div style={{ fontSize: "1.15rem", fontWeight: 800, color: "#f8fafc", flexShrink: 0 }}>{value}</div>
		</div>
	);
}

const BasketballLabsApp = () => {
	const hasViteBasketballConfig = hasViteBasketballSupabaseConfig();
	const [games, setGames] = useState<BasketballGameStat[]>([]);
	const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
	const [points, setPoints] = useState<number | null>(null);
	const [rebounds, setRebounds] = useState<number | null>(null);
	const [assists, setAssists] = useState<number | null>(null);
	const [steals, setSteals] = useState<number | null>(null);
	const [blocks, setBlocks] = useState<number | null>(null);
	const [turnovers, setTurnovers] = useState<number | null>(null);
	const [minutes, setMinutes] = useState<number | null>(null);
	const [shotsMade, setShotsMade] = useState<number | null>(null);
	const [shotsAttempted, setShotsAttempted] = useState<number | null>(null);
	const [threesMade, setThreesMade] = useState<number | null>(null);
	const [threesAttempted, setThreesAttempted] = useState<number | null>(null);
	const [freeThrowsMade, setFreeThrowsMade] = useState<number | null>(null);
	const [freeThrowsAttempted, setFreeThrowsAttempted] = useState<number | null>(null);
	const [teammateSlots, setTeammateSlots] = useState<TeammateSlotRow[]>(() => [
		{ id: randomUuid(), value: "" },
	]);
	const [notes, setNotes] = useState("");
	const [result, setResult] = useState<"W" | "L">("W");
	const [myTeamScore, setMyTeamScore] = useState<number | null>(null);
	const [opponentScore, setOpponentScore] = useState<number | null>(null);

	const [editTarget, setEditTarget] = useState<BasketballGameStat | null>(null);
	const [editDate, setEditDate] = useState("");
	const [editPoints, setEditPoints] = useState(0);
	const [editRebounds, setEditRebounds] = useState(0);
	const [editAssists, setEditAssists] = useState(0);
	const [editSteals, setEditSteals] = useState(0);
	const [editBlocks, setEditBlocks] = useState(0);
	const [editTurnovers, setEditTurnovers] = useState(0);
	const [editMinutes, setEditMinutes] = useState(0);
	const [editShotsMade, setEditShotsMade] = useState(0);
	const [editShotsAttempted, setEditShotsAttempted] = useState(0);
	const [editThreesMade, setEditThreesMade] = useState(0);
	const [editThreesAttempted, setEditThreesAttempted] = useState(0);
	const [editFreeThrowsMade, setEditFreeThrowsMade] = useState(0);
	const [editFreeThrowsAttempted, setEditFreeThrowsAttempted] = useState(0);
	const [editTeammateSlots, setEditTeammateSlots] = useState<TeammateSlotRow[]>([]);
	const [editNotes, setEditNotes] = useState("");
	const [editResult, setEditResult] = useState<"W" | "L">("W");
	const [editMyTeamScore, setEditMyTeamScore] = useState<number | null>(null);
	const [editOpponentScore, setEditOpponentScore] = useState<number | null>(null);
	const [editSaving, setEditSaving] = useState(false);

	const [chatMessages, setChatMessages] = useState<ChatTurn[]>([]);
	const [chatInput, setChatInput] = useState("");
	const [aiLoading, setAiLoading] = useState(false);
	const [chatError, setChatError] = useState<string | null>(null);
	const [gamesLoading, setGamesLoading] = useState(true);
	const [dbError, setDbError] = useState<string | null>(null);
	const [savingGame, setSavingGame] = useState(false);
	const [removingGameId, setRemovingGameId] = useState<string | null>(null);
	/** Display label when signed in with email + PIN; null when logged out or still resolving auth. */
	const [hoopsAccountLabel, setHoopsAccountLabel] = useState<string | null>(null);
	const [configBootstrapDone, setConfigBootstrapDone] = useState(hasViteBasketballConfig);
	const [hoopsAuthReady, setHoopsAuthReady] = useState(
		() => !hasViteBasketballConfig || !isBasketballSupabaseConfigured()
	);
	const [hoopsUserId, setHoopsUserId] = useState<string | null>(null);
	const [syncNotice, setSyncNotice] = useState<string | null>(null);
	const isOnline = useNavigatorOnline();
	const [hoopsConfigHint, setHoopsConfigHint] = useState<string | null>(null);
	const [activeTab, setActiveTab] = useState<HoopsTab>("home");
	/** Tab user was on before opening New game — back arrow returns here. */
	const tabBeforeNewGameRef = useRef<HoopsTab>("home");
	const openNewGameTab = useCallback(() => {
		scrollHoopsShellToTop();
		if (activeTab !== "new-game") {
			tabBeforeNewGameRef.current = activeTab;
		}
		setActiveTab("new-game");
	}, [activeTab]);

	useEffect(() => {
		scrollHoopsShellToTop();
	}, [activeTab]);

	useEffect(() => {
		if (hasViteBasketballConfig) return;
		let cancelled = false;
		void ensureBasketballSupabaseRuntimeConfig().then((ok) => {
			if (cancelled) return;
			if (ok) {
				setHoopsAuthReady(false);
				setHoopsConfigHint(null);
			} else {
				setHoopsConfigHint(getLastBasketballPublicConfigHint());
			}
			setConfigBootstrapDone(true);
		});
		return () => {
			cancelled = true;
		};
	}, [hasViteBasketballConfig]);

	const importInputRef = useRef<HTMLInputElement>(null);
	const coachChatTextareaRef = useRef<HTMLTextAreaElement | null>(null);
	const removeGameAnimTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const wasOnlineRef = useRef<boolean | null>(null);
	const hoopsUserIdRef = useRef<string | null>(null);

	const flushPendingToSupabase = useCallback(async (userId: string) => {
		const pending = readPendingOps(userId);
		if (pending.length === 0) return { ok: true as const };
		const sb = getBasketballSupabase();
		const {
			data: { session },
		} = await sb.auth.getSession();
		if (!session?.user || session.user.id !== userId) {
			return { ok: false as const, error: "Not signed in." };
		}
		for (const op of pending) {
			if (op.type === "insert") {
				const game = parseGameRecord(op.game);
				if (!game) continue;
				const { error } = await sb.from("basketball_games").insert(gameToRow(game, userId));
				if (error) return { ok: false as const, error: error.message };
			} else if (op.type === "update") {
				const game = parseGameRecord(op.game);
				if (!game) return { ok: false as const, error: "Could not read a game in the offline queue." };
				const full = gameToRow(game, userId);
				const { id: _rowId, ...updates } = full;
				const { error } = await sb
					.from("basketball_games")
					.update(updates)
					.eq("id", game.id)
					.eq("user_id", userId);
				if (error) return { ok: false as const, error: error.message };
			} else if (op.type === "delete") {
				const { error } = await sb.from("basketball_games").delete().eq("id", op.id).eq("user_id", userId);
				if (error) return { ok: false as const, error: error.message };
			}
		}
		writePendingOps(userId, []);
		return { ok: true as const };
	}, []);

	useLayoutEffect(() => {
		if (!editTarget) return;
		setEditDate(editTarget.date);
		setEditPoints(editTarget.points);
		setEditRebounds(editTarget.rebounds);
		setEditAssists(editTarget.assists);
		setEditSteals(editTarget.steals);
		setEditBlocks(editTarget.blocks);
		setEditTurnovers(editTarget.turnovers);
		setEditMinutes(editTarget.minutes);
		setEditShotsMade(editTarget.shotsMade);
		setEditShotsAttempted(editTarget.shotsAttempted);
		setEditThreesMade(editTarget.threesMade);
		setEditThreesAttempted(editTarget.threesAttempted);
		setEditFreeThrowsMade(editTarget.freeThrowsMade ?? 0);
		setEditFreeThrowsAttempted(editTarget.freeThrowsAttempted ?? 0);
		setEditTeammateSlots(teammateSlotRowsFromString(editTarget.teammates));
		setEditNotes(editTarget.notes);
		setEditResult(editTarget.result === "L" ? "L" : "W");
		setEditMyTeamScore(editTarget.myTeamScore);
		setEditOpponentScore(editTarget.opponentScore);
	}, [editTarget]);

	useEffect(() => {
		if (!configBootstrapDone) return;
		if (!isBasketballSupabaseConfigured()) {
			setGames([]);
			setDbError(BASKETBALL_SUPABASE_REQUIRED_MSG);
			setGamesLoading(false);
			setHoopsAccountLabel(null);
			setHoopsAuthReady(true);
			return;
		}

		const sb = getBasketballSupabase();
		let seq = 0;

		const handleSession = async (session: Session | null) => {
			const run = ++seq;

			if (!session?.user) {
				if (run !== seq) return;
				setHoopsUserId(null);
				setHoopsAccountLabel(null);
				setGames([]);
				setDbError(null);
				setChatMessages([]);
				setGamesLoading(false);
				setHoopsAuthReady(true);
				return;
			}

			if (session.user.is_anonymous) {
				await sb.auth.signOut();
				return;
			}

			if (!isHoopsPinSessionUser(session.user)) {
				await sb.auth.signOut();
				return;
			}

			if (run !== seq) return;
			const userId = session.user.id;
			setHoopsUserId(userId);
			setHoopsAccountLabel(formatHoopsAccountLabel(session.user));
			setGamesLoading(true);
			setDbError(null);

			if (typeof navigator !== "undefined" && !navigator.onLine) {
				const cached = gamesFromSnapshotForUser(userId);
				if (cached !== null) {
					setGames(cached);
					setDbError(null);
				} else {
					setGames([]);
					setDbError(null);
				}
				setGamesLoading(false);
				setHoopsAuthReady(true);
				return;
			}

			const flush = await flushPendingToSupabase(userId);
			if (run !== seq) return;
			if (!flush.ok) {
				setDbError(flush.error);
				const cached = gamesFromSnapshotForUser(userId);
				if (cached !== null) setGames(cached);
				else setGames([]);
				setGamesLoading(false);
				setHoopsAuthReady(true);
				return;
			}

			const { data, error } = await sb
				.from("basketball_games")
				.select("*")
				.order("game_date", { ascending: false });

			if (run !== seq) return;

			if (error) {
				const cached = gamesFromSnapshotForUser(userId);
				if (cached !== null) {
					setGames(cached);
					setDbError(null);
				} else {
					setDbError(error.message);
					setGames([]);
				}
			} else {
				const loaded = (data ?? [])
					.map((r) => rowToGame(r as Record<string, unknown>))
					.filter((g): g is BasketballGameStat => g !== null);
				setGames(loaded);
				writeGamesSnapshot(userId, loaded);
				setDbError(null);
			}
			setGamesLoading(false);
			setHoopsAuthReady(true);
		};

		const {
			data: { subscription },
		} = sb.auth.onAuthStateChange((_event, session) => {
			void handleSession(session);
		});

		return () => {
			seq = -1;
			subscription.unsubscribe();
		};
	}, [configBootstrapDone, flushPendingToSupabase]);

	useEffect(() => {
		hoopsUserIdRef.current = hoopsUserId;
	}, [hoopsUserId]);

	useEffect(() => {
		if (wasOnlineRef.current === null) {
			wasOnlineRef.current = isOnline;
			return;
		}
		const prev = wasOnlineRef.current;
		wasOnlineRef.current = isOnline;
		const reconnected = prev === false && isOnline === true;
		if (!reconnected) return;
		if (!configBootstrapDone || !isBasketballSupabaseConfigured()) return;
		const userId = hoopsUserIdRef.current;
		if (!userId) return;

		void (async () => {
			const pending = readPendingOps(userId);
			const hadPending = pending.length > 0;
			setSyncNotice(hadPending ? "Back online. Syncing…" : "Back online. Updating…");
			try {
				if (hadPending) {
					const flush = await flushPendingToSupabase(userId);
					if (!flush.ok) {
						setDbError(flush.error);
						setSyncNotice(null);
						return;
					}
				}
				const sb = getBasketballSupabase();
				const { data, error } = await sb
					.from("basketball_games")
					.select("*")
					.order("game_date", { ascending: false });
				if (error) throw new Error(error.message);
				const loaded = (data ?? [])
					.map((r) => rowToGame(r as Record<string, unknown>))
					.filter((g): g is BasketballGameStat => g !== null);
				setGames(loaded);
				writeGamesSnapshot(userId, loaded);
				setDbError(null);
				setSyncNotice(hadPending ? "All synced." : "Up to date.");
			} catch {
				setSyncNotice(null);
			}
		})();
	}, [isOnline, configBootstrapDone, flushPendingToSupabase]);

	useEffect(() => {
		if (!syncNotice) return;
		const t = window.setTimeout(() => setSyncNotice(null), 3200);
		return () => window.clearTimeout(t);
	}, [syncNotice]);

	useEffect(() => {
		if (!isOnline) setSyncNotice(null);
	}, [isOnline]);

	useEffect(() => {
		return () => {
			if (removeGameAnimTimerRef.current) clearTimeout(removeGameAnimTimerRef.current);
		};
	}, []);

	useEffect(() => {
		if (myTeamScore === null || opponentScore === null) return;
		if (myTeamScore > opponentScore) setResult("W");
		else if (myTeamScore < opponentScore) setResult("L");
	}, [myTeamScore, opponentScore]);

	useEffect(() => {
		if (!editTarget) return;
		if (editMyTeamScore === null || editOpponentScore === null) return;
		if (editMyTeamScore > editOpponentScore) setEditResult("W");
		else if (editMyTeamScore < editOpponentScore) setEditResult("L");
	}, [editTarget, editMyTeamScore, editOpponentScore]);

	const basketballAiPlayerLogContext = useMemo(() => formatPlayerLogJsonForAiContext(games), [games]);
	const seasonStats = useMemo(() => computeSeasonStats(games), [games]);
	const profileAggregates = useMemo(() => computeProfileAggregates(games), [games]);
	const hoopsImprovementDayKey = (() => {
		const d = new Date();
		return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
	})();
	const hoopsHomeImprovementTips = useMemo(() => {
		if (games.length < HOOPS_AI_COACH_HOME_UNLOCK_GAMES) return [];
		const all = buildHoopsWinTacticsFromLoggedGames(games, profileAggregates);
		return pickDailyHoopsImprovementTips(all, hoopsImprovementDayKey);
	}, [games, profileAggregates, hoopsImprovementDayKey]);
	const basketballAiImprovementContext = useMemo(
		() => formatHomeImprovementTipsForAiContext(hoopsHomeImprovementTips, hoopsImprovementDayKey),
		[hoopsHomeImprovementTips, hoopsImprovementDayKey]
	);
	const gamesByMonthYear = useMemo(() => groupGamesByMonthYear(games), [games]);

	const addGame = async (e: React.FormEvent) => {
		e.preventDefault();
		setDbError(null);
		const game: BasketballGameStat = {
			id: randomUuid(),
			date,
			myTeamScore,
			opponentScore,
			points: points ?? 0,
			rebounds: rebounds ?? 0,
			assists: assists ?? 0,
			steals: steals ?? 0,
			blocks: blocks ?? 0,
			turnovers: turnovers ?? 0,
			minutes: minutes ?? 0,
			shotsMade: shotsMade ?? 0,
			shotsAttempted: shotsAttempted ?? 0,
			threesMade: threesMade ?? 0,
			threesAttempted: threesAttempted ?? 0,
			freeThrowsMade: freeThrowsMade ?? 0,
			freeThrowsAttempted: freeThrowsAttempted ?? 0,
			teammates: persistedTeammatesFromSlots(teammateSlots),
			notes: notes.trim(),
			result,
		};
		setSavingGame(true);
		try {
			if (!isBasketballSupabaseConfigured()) {
				setDbError(BASKETBALL_SUPABASE_REQUIRED_MSG);
				return;
			}
			const sb = getBasketballSupabase();
			const {
				data: { session },
			} = await sb.auth.getSession();
			if (!session?.user) throw new Error("Not signed in. Refresh the page and try again.");
			const uid = session.user.id;
			if (typeof navigator !== "undefined" && !navigator.onLine) {
				setGames((prev) => {
					const next = [game, ...prev];
					writeGamesSnapshot(uid, next);
					return next;
				});
				appendPendingOp(uid, { type: "insert", game: { ...game } });
				setDbError(null);
			} else {
				const { error } = await sb.from("basketball_games").insert(gameToRow(game, uid));
				if (error) throw error;
				setGames((prev) => {
					const next = [game, ...prev];
					writeGamesSnapshot(uid, next);
					return next;
				});
				setDbError(null);
			}
			setTeammateSlots([{ id: randomUuid(), value: "" }]);
			setNotes("");
			setResult("W");
			setMyTeamScore(null);
			setOpponentScore(null);
			setPoints(null);
			setRebounds(null);
			setAssists(null);
			setSteals(null);
			setBlocks(null);
			setTurnovers(null);
			setMinutes(null);
			setShotsMade(null);
			setShotsAttempted(null);
			setThreesMade(null);
			setThreesAttempted(null);
			setFreeThrowsMade(null);
			setFreeThrowsAttempted(null);
			setActiveTab("games");
		} catch (err) {
			setDbError(err instanceof Error ? err.message : "Could not save game.");
		} finally {
			setSavingGame(false);
		}
	};

	const deleteGame = async (id: string) => {
		setDbError(null);
		try {
			if (!isBasketballSupabaseConfigured()) {
				setDbError(BASKETBALL_SUPABASE_REQUIRED_MSG);
				return;
			}
			const sb = getBasketballSupabase();
			const {
				data: { session },
			} = await sb.auth.getSession();
			if (!session?.user) throw new Error("Not signed in.");
			const uid = session.user.id;
			if (typeof navigator !== "undefined" && !navigator.onLine) {
				setGames((prev) => {
					const next = prev.filter((g) => g.id !== id);
					writeGamesSnapshot(uid, next);
					return next;
				});
				appendPendingOp(uid, { type: "delete", id });
			} else {
				const { error } = await sb
					.from("basketball_games")
					.delete()
					.eq("id", id)
					.eq("user_id", uid);
				if (error) throw error;
				setGames((prev) => {
					const next = prev.filter((g) => g.id !== id);
					writeGamesSnapshot(uid, next);
					return next;
				});
			}
		} catch (err) {
			setDbError(err instanceof Error ? err.message : "Could not delete game.");
		}
	};

	/** Fade + collapse, then persist removal (matches `.hoops-game-row` / `--exit` in App.css). */
	const requestRemoveGame = (id: string) => {
		if (removingGameId !== null) return;
		setRemovingGameId(id);
		if (removeGameAnimTimerRef.current) clearTimeout(removeGameAnimTimerRef.current);
		const reduced =
			typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		const delay = reduced ? 0 : REMOVE_GAME_ANIM_MS;
		removeGameAnimTimerRef.current = setTimeout(() => {
			removeGameAnimTimerRef.current = null;
			void (async () => {
				await deleteGame(id);
				setRemovingGameId(null);
			})();
		}, delay);
	};

	const deleteGameFromEditModal = () => {
		if (!editTarget || editSaving) return;
		const id = editTarget.id;
		setEditTarget(null);
		requestRemoveGame(id);
	};

	const saveEdit = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!editTarget) return;
		setDbError(null);
		const next: BasketballGameStat = {
			...editTarget,
			date: editDate,
			myTeamScore: editMyTeamScore,
			opponentScore: editOpponentScore,
			points: Number(editPoints) || 0,
			rebounds: Number(editRebounds) || 0,
			assists: Number(editAssists) || 0,
			steals: Number(editSteals) || 0,
			blocks: Number(editBlocks) || 0,
			turnovers: Number(editTurnovers) || 0,
			minutes: Number(editMinutes) || 0,
			shotsMade: Number(editShotsMade) || 0,
			shotsAttempted: Number(editShotsAttempted) || 0,
			threesMade: Number(editThreesMade) || 0,
			threesAttempted: Number(editThreesAttempted) || 0,
			freeThrowsMade: Number(editFreeThrowsMade) || 0,
			freeThrowsAttempted: Number(editFreeThrowsAttempted) || 0,
			teammates: persistedTeammatesFromSlots(editTeammateSlots),
			notes: editNotes.trim(),
			result: editResult,
		};
		setEditSaving(true);
		try {
			if (!isBasketballSupabaseConfigured()) {
				setDbError(BASKETBALL_SUPABASE_REQUIRED_MSG);
				return;
			}
			const sb = getBasketballSupabase();
			const {
				data: { session },
			} = await sb.auth.getSession();
			if (!session?.user) throw new Error("Not signed in.");
			const uid = session.user.id;
			if (typeof navigator !== "undefined" && !navigator.onLine) {
				setGames((prev) => {
					const n = prev.map((g) => (g.id === next.id ? next : g));
					writeGamesSnapshot(uid, n);
					return n;
				});
				appendPendingOp(uid, { type: "update", game: { ...next } });
				setDbError(null);
				setEditTarget(null);
			} else {
				const full = gameToRow(next, uid);
				const { id: _rowId, ...updates } = full;
				const { error } = await sb
					.from("basketball_games")
					.update(updates)
					.eq("id", next.id)
					.eq("user_id", uid);
				if (error) throw error;
				setGames((prev) => {
					const n = prev.map((g) => (g.id === next.id ? next : g));
					writeGamesSnapshot(uid, n);
					return n;
				});
				setDbError(null);
				setEditTarget(null);
			}
		} catch (err) {
			setDbError(err instanceof Error ? err.message : "Could not save changes.");
		} finally {
			setEditSaving(false);
		}
	};

	const exportGamesJson = () => {
		if (typeof navigator !== "undefined" && !navigator.onLine) {
			setDbError("Export is unavailable while you're offline. Connect to the internet to export your log.");
			return;
		}
		try {
			const doc = { version: 1, games };
			const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
			const a = document.createElement("a");
			a.href = URL.createObjectURL(blob);
			a.download = "basketball-games.json";
			a.click();
			URL.revokeObjectURL(a.href);
			setDbError(null);
		} catch (e) {
			setDbError(e instanceof Error ? e.message : "Export failed.");
		}
	};

	const onImportJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		e.target.value = "";
		if (!file) return;
		const reader = new FileReader();
		reader.onload = () => {
			void (async () => {
				try {
					if (typeof navigator !== "undefined" && !navigator.onLine) {
						setDbError("Import is unavailable while you're offline. Connect to the internet to import a backup.");
						return;
					}
					const parsed = JSON.parse(reader.result as string) as { games?: unknown } | unknown[];
					const arr = Array.isArray(parsed)
						? parsed
						: parsed && typeof parsed === "object" && Array.isArray((parsed as { games?: unknown }).games)
							? (parsed as { games: unknown[] }).games
							: [];
					const list = arr.map(parseGameRecord).filter((g): g is BasketballGameStat => g !== null);
					if (list.length === 0) {
						setDbError('No valid games found in JSON (expected { "version": 1, "games": [...] }).');
						return;
					}
					list.sort((a, b) => b.date.localeCompare(a.date));
					if (!isBasketballSupabaseConfigured()) {
						setDbError(BASKETBALL_SUPABASE_REQUIRED_MSG);
						return;
					}
					const sb = getBasketballSupabase();
					const {
						data: { session },
					} = await sb.auth.getSession();
					if (!session?.user) {
						setDbError("Not signed in — cannot import to the database.");
						return;
					}
					const { error: delErr } = await sb.from("basketball_games").delete().eq("user_id", session.user.id);
					if (delErr) throw delErr;
					const rows = list.map((g) => gameToRow(g, session.user.id));
					const { error: insErr } = await sb.from("basketball_games").insert(rows);
					if (insErr) throw insErr;
					setGames(list);
					writeGamesSnapshot(session.user.id, list);
					writePendingOps(session.user.id, []);
					setDbError(null);
				} catch (err) {
					if (err instanceof SyntaxError) {
						setDbError("Could not read that file — use a JSON export from this app.");
					} else {
						setDbError(err instanceof Error ? err.message : "Import failed.");
					}
				}
			})();
		};
		reader.readAsText(file);
	};

	const callAi = async (messages: ChatTurn[]) => {
		if (typeof navigator !== "undefined" && !navigator.onLine) {
			setChatError("AI Coach is unavailable while you're offline.");
			return null;
		}
		setChatError(null);
		setAiLoading(true);
		try {
			// Plain fetch: coach route is intentionally unauthenticated so mobile Safari still works
			// when Supabase session tokens are not attached to cross-origin requests.
			const res = await fetch(buildApiUrl("/api/labs/basketball/openrouter/chat"), {
				method: "POST",
				// Omit cookies — route is unauthenticated; `include` triggers credentialed CORS and fails if the API omits `Access-Control-Allow-Credentials`.
				credentials: "omit",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					model: BASKETBALL_COACH_OPENROUTER_MODEL,
					messages,
					statsContext: basketballAiPlayerLogContext,
					...(basketballAiImprovementContext.trim()
						? { improvementContext: basketballAiImprovementContext }
						: {}),
				}),
			});
			const raw = await res.text();
			let data: { success?: boolean; error?: string; content?: string };
			try {
				data = raw ? (JSON.parse(raw) as typeof data) : {};
			} catch {
				setChatError(
					`Bad response from API (${res.status}). Is the server running (npm run server) and reachable at your VITE_API_BASE_URL?`
				);
				return null;
			}
			if (!res.ok || !data.success) {
				const err = (data.error as string) || `Request failed (${res.status})`;
				setChatError(err);
				return null;
			}
			return data.content as string;
		} catch {
			const err = "Network error. Check connection and try again.";
			setChatError(err);
			return null;
		} finally {
			setAiLoading(false);
		}
	};

	const focusCoachChatInput = useCallback(() => {
		queueMicrotask(() => coachChatTextareaRef.current?.focus());
	}, []);

	const sendChat = async (e?: React.FormEvent) => {
		e?.preventDefault();
		const msg = chatInput.trim();
		if (!msg || aiLoading) return;
		if (typeof navigator !== "undefined" && !navigator.onLine) {
			setChatError("AI Coach is unavailable while you're offline.");
			return;
		}
		setChatInput("");
		focusCoachChatInput();
		const nextHistory: ChatTurn[] = [...chatMessages, { role: "user", content: msg }];
		setChatMessages(nextHistory);
		const text = await callAi(nextHistory);
		if (text) setChatMessages([...nextHistory, { role: "assistant", content: text }]);
		else setChatInput(msg);
		focusCoachChatInput();
	};

	const recentHomeGames = useMemo(
		() => [...games].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3),
		[games],
	);

	const gameRow = (g: BasketballGameStat) => {
		const playersCount = teammateCountIncludingSelf(g.teammates);
		const rosterText = formatPlayersRosterLine(g.teammates, playersCount);
		return (
		<li
			key={g.id}
			className={`hoops-game-row${removingGameId === g.id ? " hoops-game-row--exit" : ""}`}
			style={{ ...gameEntryCardStyle, listStyle: "none" }}
		>
			<div className="d-flex justify-content-between align-items-center gap-2">
				<div className="d-flex align-items-center gap-2 flex-grow-1" style={{ minWidth: 0 }}>
					<div
						className="flex-shrink-0 d-flex align-items-center justify-content-center"
						style={{ minWidth: "2.4rem", textAlign: "center", lineHeight: 1.25 }}
					>
						{g.result ? (
							<span style={{ color: gameResultColor(g.result), fontWeight: 800, fontSize: "1.8rem" }}>
								{g.result}
							</span>
						) : (
							<span style={{ color: "rgba(226,232,240,0.5)", fontWeight: 600, fontSize: "1.8rem" }}>—</span>
						)}
					</div>
					<div className="d-flex align-items-center gap-3 flex-grow-1 min-w-0">
					<div className="small flex-grow-1" style={{ color: "#cbd5e1", minWidth: 0 }}>
						<div style={{ fontSize: "0.72rem", fontWeight: 400, color: "#94a3b8", lineHeight: 1.25 }}>
							{formatGameCardDisplayDate(g.date)}
						</div>
						<div style={{ marginTop: 6 }}>
							{g.points} PTS · {g.rebounds} REB · {g.assists} AST · {g.steals} STL · {g.blocks} BLK ·{" "}
							{g.turnovers} TO · {g.minutes} min · {g.shotsMade} SM · {g.shotsAttempted} SA · {g.threesMade} 3PM ·{" "}
							{g.threesAttempted} 3PA · {g.freeThrowsMade ?? 0} FTM · {g.freeThrowsAttempted ?? 0} FTA
						</div>
						<div
							className="d-flex align-items-start gap-2"
							style={{ marginTop: 6, color: "#94a3b8" }}
							aria-label={rosterText}
						>
							<UserRound size={15} strokeWidth={2} color="#94a3b8" aria-hidden className="flex-shrink-0 mt-0" />
							<span style={{ fontSize: "0.72rem", fontWeight: 400, lineHeight: 1.4, textAlign: "left" }}>
								{rosterText}
							</span>
						</div>
						{g.notes.trim() ? (
							<div
								className="d-flex align-items-start gap-2"
								style={{ marginTop: 6, color: "#94a3b8" }}
							>
								<StickyNote size={15} strokeWidth={2} color="#94a3b8" aria-hidden className="flex-shrink-0 mt-0" />
								<span
									style={{
										fontSize: "0.7rem",
										lineHeight: 1.45,
										whiteSpace: "pre-wrap",
										wordBreak: "break-word",
										textAlign: "left",
									}}
								>
									{g.notes.trim()}
								</span>
							</div>
						) : null}
					</div>
					<span
						className="flex-shrink-0"
						style={{
							fontSize: HOOPS_CARD_SCORE_FONT_GAME_HISTORY,
							fontWeight: 800,
							color: "#e2e8f0",
							fontVariantNumeric: "tabular-nums",
							letterSpacing: "0.04em",
							lineHeight: 1.1,
						}}
					>
						{formatFinalScoreHyphen(g)}
					</span>
					</div>
				</div>
				<div className="d-flex align-items-center flex-shrink-0">
					<button
						type="button"
						className="border-0 bg-transparent p-1 rounded-2 d-inline-flex align-items-center justify-content-center text-decoration-none"
						style={{ color: "#7dd3fc", lineHeight: 0 }}
						aria-label="Edit game"
						onClick={() => setEditTarget(g)}
					>
						<Pencil size={18} strokeWidth={2} color="currentColor" aria-hidden />
					</button>
				</div>
			</div>
		</li>
		);
	};

	const recentHomeGameRow = (g: BasketballGameStat) => {
		const playersCount = teammateCountIncludingSelf(g.teammates);
		return (
		<li key={g.id} style={{ ...gameEntryCardStyle, listStyle: "none" }}>
			<div className="d-flex align-items-center gap-2" style={{ minWidth: 0 }}>
				<div
					className="flex-shrink-0 d-flex align-items-center justify-content-center"
					style={{ minWidth: "2.25rem", textAlign: "center", lineHeight: 1.25 }}
				>
					{g.result ? (
						<span style={{ color: gameResultColor(g.result), fontWeight: 800, fontSize: "1.71rem" }}>
							{g.result}
						</span>
					) : (
						<span style={{ color: "rgba(226,232,240,0.5)", fontWeight: 600, fontSize: "1.71rem" }}>—</span>
					)}
				</div>
				<div className="d-flex align-items-center gap-3 flex-grow-1 min-w-0">
				<div className="flex-grow-1" style={{ minWidth: 0 }}>
					<div style={{ fontSize: "0.7rem", fontWeight: 400, color: "#9ca3af", lineHeight: 1.25 }}>
						{formatGameCardDisplayDate(g.date)}
					</div>
					<div
						style={{
							marginTop: 8,
							fontSize: "0.8rem",
							fontWeight: 400,
							color: "#e5e7eb",
							lineHeight: 1.4,
						}}
					>
						{g.points} PTS · {g.rebounds} REB · {g.assists} AST · {g.steals} STL · {g.blocks} BLK
					</div>
					<div
						className="d-flex align-items-center gap-2"
						style={{ marginTop: 6, color: "#9ca3af" }}
						aria-label={`${playersCount} players, including you`}
					>
						<UserRound size={14} strokeWidth={2} color="#9ca3af" aria-hidden />
						<span style={{ fontSize: "0.72rem", fontWeight: 400 }}>{playersCount}</span>
					</div>
				</div>
				<span
					className="flex-shrink-0"
					style={{
						fontSize: HOOPS_CARD_SCORE_FONT_HOME,
						fontWeight: 800,
						color: "#e5e7eb",
						fontVariantNumeric: "tabular-nums",
						letterSpacing: "0.04em",
						lineHeight: 1.1,
					}}
				>
					{formatFinalScoreHyphen(g)}
				</span>
				</div>
			</div>
		</li>
		);
	};

	const newGameForm = (
		<Form onSubmit={addGame}>
			<HoopsFieldChrome label="Date" htmlFor="hoops-new-date" useCalendarIcon className="mb-2">
				<Form.Control
					id="hoops-new-date"
					type="date"
					value={date}
					onChange={(e) => setDate(e.target.value)}
					onClick={(e) => openNativeDatePicker(e.currentTarget)}
					required
					className="hoops-field-chrome-input border-0 shadow-none hoops-date-input"
					style={{ colorScheme: "dark" }}
				/>
			</HoopsFieldChrome>
			<div className="mt-2">
				<div
					className="mb-2 px-1"
					style={{
						fontSize: "0.62rem",
						fontWeight: 700,
						letterSpacing: "0.1em",
						color: "#64748b",
						textTransform: "uppercase",
					}}
				>
					Final score
				</div>
				<div className="d-flex flex-column" style={{ gap: "0.65rem" }}>
					<HoopsFieldChrome label="My team" htmlFor="hoops-new-my-team-score" wideLabel stat>
						<Form.Control
							id="hoops-new-my-team-score"
							type="text"
							inputMode="numeric"
							autoComplete="off"
							spellCheck={false}
							value={optionalScoreInputValue(myTeamScore)}
							onChange={onOptionalScoreInputChange(setMyTeamScore)}
							className="hoops-field-chrome-input hoops-field-chrome-input--no-spinner border-0 shadow-none"
						/>
					</HoopsFieldChrome>
					<HoopsFieldChrome label="Opponent" htmlFor="hoops-new-opponent-score" wideLabel stat>
						<Form.Control
							id="hoops-new-opponent-score"
							type="text"
							inputMode="numeric"
							autoComplete="off"
							spellCheck={false}
							value={optionalScoreInputValue(opponentScore)}
							onChange={onOptionalScoreInputChange(setOpponentScore)}
							className="hoops-field-chrome-input hoops-field-chrome-input--no-spinner border-0 shadow-none"
						/>
					</HoopsFieldChrome>
				</div>
			</div>
			<div
				style={{
					marginTop: 14,
					paddingTop: 16,
					borderTop: "1px solid rgba(248, 250, 252, 0.1)",
				}}
			>
				<div
					className="mb-2 px-1"
					style={{
						fontSize: "0.62rem",
						fontWeight: 700,
						letterSpacing: "0.1em",
						color: "#64748b",
						textTransform: "uppercase",
					}}
				>
					Your stats
				</div>
				<div style={{ display: "flex", flexDirection: "column", gap: "0.55rem" }}>
				{(
					[
						["PTS", points, setPoints],
						["REB", rebounds, setRebounds],
						["AST", assists, setAssists],
						["STL", steals, setSteals],
						["BLK", blocks, setBlocks],
						["TO", turnovers, setTurnovers],
						["Min", minutes, setMinutes],
						["SM", shotsMade, setShotsMade],
						["SA", shotsAttempted, setShotsAttempted],
						["3PM", threesMade, setThreesMade],
						["3PA", threesAttempted, setThreesAttempted],
						["FTM", freeThrowsMade, setFreeThrowsMade],
						["FTA", freeThrowsAttempted, setFreeThrowsAttempted],
					] as const
				).map(([label, val, setVal]) => (
					<HoopsFieldChrome key={label} label={label} htmlFor={`hoops-new-stat-${label}`} stat>
						<Form.Control
							id={`hoops-new-stat-${label}`}
							type="text"
							inputMode="numeric"
							pattern="[0-9]*"
							autoComplete="off"
							spellCheck={false}
							value={nonNegIntNullableInputValue(val)}
							onChange={onNonNegIntNullableChange(setVal)}
							className="hoops-field-chrome-input hoops-field-chrome-input--no-spinner border-0 shadow-none"
						/>
					</HoopsFieldChrome>
				))}
				</div>
			</div>
			<div
				style={{
					marginTop: 14,
					paddingTop: 16,
					borderTop: "1px solid rgba(248, 250, 252, 0.1)",
				}}
			>
				<div
					className="mb-1 px-1"
					style={{
						fontSize: "0.62rem",
						fontWeight: 700,
						letterSpacing: "0.1em",
						color: "#64748b",
						textTransform: "uppercase",
					}}
				>
					Played with
				</div>
				<div className="d-flex flex-column gap-2">
				{teammateSlots.map((row, i) => {
					const isLast = i === teammateSlots.length - 1;
					return (
						<HoopsFieldChrome key={row.id} label={`P${i + 1}`} htmlFor={`hoops-new-teammate-${row.id}`}>
							<div className="hoops-field-chrome-slot hoops-teammate-slot d-flex align-items-center min-w-0">
								<Form.Control
									id={`hoops-new-teammate-${row.id}`}
									value={row.value}
									onChange={(e) => {
										const v = e.target.value;
										setTeammateSlots((prev) =>
											prev.map((r) => (r.id === row.id ? { ...r, value: v } : r)),
										);
									}}
									placeholder="Name"
									className="hoops-field-chrome-input border-0 shadow-none flex-grow-1"
									style={{ minWidth: 0 }}
								/>
								<div className="hoops-teammate-row-actions" role="group" aria-label="Player row actions">
									{i > 0 && (
										<button
											type="button"
											className="hoops-teammate-row-btn"
											aria-label={`Remove player ${i + 1}`}
											onClick={() =>
												setTeammateSlots((prev) => prev.filter((r) => r.id !== row.id))
											}
										>
											<Minus size={16} strokeWidth={2.25} color="#cbd5e1" aria-hidden />
										</button>
									)}
									{isLast && (
										<button
											type="button"
											className="hoops-teammate-row-btn"
											aria-label="Add another player"
											onClick={() =>
												setTeammateSlots((prev) => [...prev, { id: randomUuid(), value: "" }])
											}
										>
											<Plus size={16} strokeWidth={2.25} color="#cbd5e1" aria-hidden />
										</button>
									)}
								</div>
							</div>
						</HoopsFieldChrome>
					);
				})}
				</div>
			</div>
			<HoopsResultPick value={result} onChange={setResult} className="mt-2" />
			<HoopsFieldChrome label="Notes" htmlFor="hoops-new-notes" multiline className="mt-2">
				<Form.Control
					id="hoops-new-notes"
					as="textarea"
					rows={3}
					value={notes}
					onChange={(e) => setNotes(e.target.value)}
					className="hoops-field-chrome-input hoops-field-chrome-textarea border-0 shadow-none"
				/>
			</HoopsFieldChrome>
			<button
				type="submit"
				className="w-100 mt-3 d-inline-flex align-items-center justify-content-center gap-2 hoops-save-season-btn"
				style={{
					borderRadius: 9999,
					padding: "14px 22px",
					fontWeight: 600,
					fontSize: "0.95rem",
					letterSpacing: "-0.01em",
					backgroundColor: "#2c2c2e",
					border: "1px solid rgba(255, 255, 255, 0.16)",
					color: "#ffffff",
					boxShadow: "none",
					cursor: savingGame || gamesLoading ? "not-allowed" : "pointer",
				}}
				disabled={savingGame || gamesLoading}
			>
				{savingGame ? (
					<>
						<Spinner animation="border" size="sm" className="text-light" role="status" />
						<span>Saving…</span>
					</>
				) : (
					<span className="d-inline-flex align-items-center gap-3">
						<span>Save to season</span>
						<ChevronRight size={20} strokeWidth={2.35} color="currentColor" aria-hidden />
					</span>
				)}
			</button>
		</Form>
	);

	const profileBackupRow = (
		<div className="d-flex flex-column gap-2">
			{!isOnline ? (
				<p className="small mb-0" style={{ color: "#94a3b8", lineHeight: 1.5 }}>
					Export and import are unavailable while you&apos;re offline. Connect to the internet to back up or
					restore your log from a file.
				</p>
			) : null}
			<div className="d-flex flex-wrap gap-2 align-items-center">
			<Button
				variant="outline-light"
				size="sm"
				className="flex-grow-1"
				style={{ borderRadius: 10, borderColor: "rgba(248,250,252,0.2)", color: "#e2e8f0" }}
				disabled={!isOnline}
				onClick={exportGamesJson}
			>
				Export JSON
			</Button>
			<Button
				variant="outline-light"
				size="sm"
				className="flex-grow-1"
				style={{ borderRadius: 10, borderColor: "rgba(248,250,252,0.2)", color: "#e2e8f0" }}
				disabled={!isOnline}
				onClick={() => importInputRef.current?.click()}
			>
				Import JSON
			</Button>
			<input
				ref={importInputRef}
				type="file"
				accept="application/json,.json"
				className="d-none"
				onChange={onImportJsonFile}
			/>
			</div>
		</div>
	);

	const signOutHoops = useCallback(async () => {
		const {
			data: { session },
		} = await getBasketballSupabase().auth.getSession();
		if (session?.user?.id) clearHoopsOfflineStorage(session.user.id);
		await getBasketballSupabase().auth.signOut();
		setActiveTab("home");
	}, []);

	const goToCoachTab = useCallback(() => {
		scrollHoopsShellToTop();
		setActiveTab("coach");
	}, []);

	const shellPadding =
		activeTab === "new-game"
			? `0 ${HOOPS_NEW_GAME_CONTENT_PAD_X} calc(1.25rem + env(safe-area-inset-bottom, 0px))`
			: `${HOOPS_SHELL_PAD_TOP} 0.75rem calc(5.75rem + env(safe-area-inset-bottom, 0px))`;

	if (!configBootstrapDone) {
		return (
			<div
				style={{
					background: HOOPS_PAGE_BG,
					minHeight: "100dvh",
					display: "flex",
					alignItems: "center",
					justifyContent: "center",
					color: "#e2e8f0",
				}}
			>
				<Spinner animation="border" role="status" aria-label="Loading" />
			</div>
		);
	}

	if (!isBasketballSupabaseConfigured()) {
		return (
			<div
				style={{
					background: HOOPS_PAGE_BG,
					minHeight: "100dvh",
					color: "#fecaca",
					padding: "1.5rem 1.25rem",
					boxSizing: "border-box",
				}}
			>
				<p style={{ maxWidth: 520, lineHeight: 1.55, margin: 0 }}>{BASKETBALL_SUPABASE_REQUIRED_MSG}</p>
				{hoopsConfigHint ? (
					<p style={{ maxWidth: 520, lineHeight: 1.55, marginTop: "1rem", marginBottom: 0, color: "#fca5a5" }}>
						{hoopsConfigHint}
					</p>
				) : null}
			</div>
		);
	}

	if (!hoopsAuthReady) {
		return (
			<div
				style={{
					background: HOOPS_PAGE_BG,
					minHeight: "100dvh",
					display: "flex",
					alignItems: "center",
					justifyContent: "center",
					color: "#e2e8f0",
				}}
			>
				<Spinner animation="border" role="status" aria-label="Loading" />
			</div>
		);
	}

	if (!hoopsAccountLabel) {
		return <BasketballPinAuth />;
	}

	const hoopsProdApiWarning =
		import.meta.env.PROD && typeof window !== "undefined" ? getHoopsApiBaseIssueMessage() : null;

	return (
		<div style={{ background: HOOPS_PAGE_BG, minHeight: "100dvh", color: "#e2e8f0" }}>
			<div style={{ ...shellStyle, padding: shellPadding }}>
				{hoopsProdApiWarning ? (
					<div
						className="small mb-2 p-2"
						style={{
							background: "rgba(248, 113, 113, 0.22)",
							borderRadius: 12,
							color: "#fecaca",
							...(activeTab === "new-game"
								? { marginTop: "calc(env(safe-area-inset-top, 0px) + 4px)" }
								: {}),
						}}
						role="alert"
					>
						{hoopsProdApiWarning}
					</div>
				) : null}
				{dbError && (
					<div
						className="small mb-2 p-2"
						style={{
							background: "rgba(248, 113, 113, 0.2)",
							borderRadius: 12,
							color: "#fecaca",
							...(activeTab === "new-game"
								? { marginTop: "calc(env(safe-area-inset-top, 0px) + 4px)" }
								: {}),
						}}
						role="alert"
					>
						{dbError}
					</div>
				)}
				{!isOnline && (
					<div
						className="small d-flex gap-2"
						style={{
							background: "rgba(251, 191, 36, 0.12)",
							borderRadius: 12,
							color: "#fde68a",
							border: "1px solid rgba(251, 191, 36, 0.28)",
							boxSizing: "border-box",
							flexShrink: 0,
							alignItems: "flex-start",
							padding: "10px 12px 12px",
							marginBottom: 12,
							overflow: "visible",
							...(activeTab === "new-game"
								? { marginTop: "calc(env(safe-area-inset-top, 0px) + 4px)" }
								: {}),
						}}
						role="status"
					>
						<WifiOff
							size={16}
							strokeWidth={2.2}
							className="flex-shrink-0"
							style={{ marginTop: 2 }}
							aria-hidden
						/>
						<span style={{ lineHeight: 1.45 }}>
							You&apos;re offline.
							{"\u00a0\u00a0"}
							Expect some limitations.
						</span>
					</div>
				)}
				{syncNotice && isOnline && (
					<div
						className="small"
						style={{
							background: "rgba(52, 211, 153, 0.14)",
							borderRadius: 12,
							color: "#a7f3d0",
							border: "1px solid rgba(52, 211, 153, 0.25)",
							boxSizing: "border-box",
							flexShrink: 0,
							padding: "10px 12px 12px",
							marginBottom: 12,
							overflow: "hidden",
							lineHeight: 1.45,
							whiteSpace: "nowrap",
							textOverflow: "ellipsis",
							...(activeTab === "new-game"
								? { marginTop: "calc(env(safe-area-inset-top, 0px) + 4px)" }
								: {}),
						}}
						role="status"
					>
						{syncNotice}
					</div>
				)}

				{/* Outside tab-panel animation so gradient + back control always paint immediately */}
				{activeTab === "new-game" && (
					<div
						style={{
							marginLeft: `-${HOOPS_NEW_GAME_CONTENT_PAD_X}`,
							marginRight: `-${HOOPS_NEW_GAME_CONTENT_PAD_X}`,
							width: `calc(100% + ${HOOPS_NEW_GAME_CONTENT_PAD_X} + ${HOOPS_NEW_GAME_CONTENT_PAD_X})`,
							boxSizing: "border-box",
							paddingTop: "calc(14px + env(safe-area-inset-top, 0px))",
							paddingBottom: 14,
							paddingLeft: HOOPS_NEW_GAME_CONTENT_PAD_X,
							paddingRight: HOOPS_NEW_GAME_CONTENT_PAD_X,
							marginBottom: 18,
							minHeight: 72,
							background: NEW_GAME_HERO_GRADIENT,
							position: "relative",
							zIndex: 2,
						}}
					>
						<button
							type="button"
							aria-label="Back"
							onClick={() => setActiveTab(tabBeforeNewGameRef.current)}
							style={{
								border: "none",
								background: "transparent",
								padding: "10px 12px 8px 0",
								margin: 0,
								minWidth: 44,
								minHeight: 44,
								display: "flex",
								alignItems: "center",
								justifyContent: "flex-start",
								color: "#e4e4e7",
							}}
						>
							<ArrowLeft size={22} strokeWidth={1.65} aria-hidden />
						</button>
					</div>
				)}

				<div key={activeTab} className="hoops-tab-panel">
				{activeTab === "home" && (
					<>
						<header
							style={{
								textAlign: "left",
								padding: `0 1rem 1.65rem`,
								marginTop: dbError ? 0 : `-${HOOPS_SHELL_PAD_TOP}`,
								marginBottom: "0.75rem",
								borderRadius: 0,
								overflow: "hidden",
								minHeight: "min(64vw, 320px)",
								display: "flex",
								flexDirection: "column",
								alignItems: "stretch",
								justifyContent: "flex-end",
								backgroundImage: `linear-gradient(to top, rgba(6, 8, 12, 0.88) 0%, rgba(6, 8, 12, 0.5) 38%, rgba(6, 8, 12, 0.12) 68%, transparent 100%), url(${HOOPS_HERO_IMAGE_SRC})`,
								backgroundSize: "100% 100%, cover",
								backgroundPosition: "center bottom, center top",
								backgroundRepeat: "no-repeat, no-repeat",
								border: "none",
								boxShadow: "none",
							}}
						>
							<div
								style={{
									width: "100%",
									display: "flex",
									flexDirection: "column",
									alignItems: "flex-start",
									gap: "0.5rem",
									boxSizing: "border-box",
								}}
							>
								<div
									className="d-flex align-items-center"
									style={{ justifyContent: "flex-start", width: "100%" }}
								>
									<SeasonFlameBadge />
									<span
										style={{
											fontFamily: HOOPS_HERO_UI_FONT,
											color: "#d1d5db",
											fontSize: "0.72rem",
											fontWeight: 500,
											letterSpacing: "0.14em",
											textTransform: "uppercase",
											textShadow: "0 1px 8px rgba(0,0,0,0.65)",
										}}
									>
										Your season
									</span>
								</div>
								<h1
									style={{
										fontFamily: HOOPS_HERO_DISPLAY_FONT,
										fontSize: "clamp(2.35rem, 10vw, 2.95rem)",
										fontWeight: 400,
										color: "#ffffff",
										margin: 0,
										padding: 0,
										letterSpacing: "0.06em",
										lineHeight: 0.95,
										textTransform: "uppercase",
										textShadow: "0 2px 20px rgba(0,0,0,0.55), 0 1px 2px rgba(0,0,0,0.85)",
									}}
								>
									HOOPS AI
								</h1>
								<p
									style={{
										fontFamily: HOOPS_HERO_UI_FONT,
										color: "#d1d5db",
										fontSize: "0.68rem",
										margin: 0,
										padding: 0,
										fontWeight: 400,
										lineHeight: 1.4,
										width: "100%",
										textShadow: "0 1px 8px rgba(0,0,0,0.55)",
									}}
								>
									Track scores & get AI-powered strategy
								</p>
							</div>
						</header>

						<div className="d-flex gap-2 mb-3">
							<button
								type="button"
								className="flex-grow-1 border-0 text-start"
								style={{
									borderRadius: 20,
									padding: "14px 12px",
									display: "flex",
									flexDirection: "row",
									alignItems: "center",
									justifyContent: "flex-start",
									gap: 12,
									background: HOOPS_PRIMARY_RED_GRADIENT,
									boxShadow: "0 8px 24px rgba(240, 75, 75, 0.4)",
								}}
								onClick={openNewGameTab}
							>
								<HoopsNewGamePlusChip style={{ alignSelf: "center" }} />
								<div
									style={{
										display: "flex",
										flexDirection: "column",
										alignItems: "flex-start",
										justifyContent: "center",
										gap: 3,
										flex: "1 1 auto",
										minWidth: 0,
										alignSelf: "stretch",
									}}
								>
									<div
										style={{
											fontWeight: 800,
											color: "#ffffff",
											fontSize: "0.95rem",
											lineHeight: 1.15,
											letterSpacing: "-0.01em",
											margin: 0,
											padding: 0,
										}}
									>
										New Game
									</div>
									<div
										style={{
											fontSize: "0.72rem",
											fontWeight: 500,
											color: "#FFB7C0",
											lineHeight: 1.2,
											margin: 0,
											padding: 0,
										}}
									>
										Start tracking
									</div>
								</div>
							</button>
							<button
								type="button"
								className="flex-grow-1 text-start"
								style={{
									borderRadius: 16,
									padding: "14px 12px",
									display: "flex",
									flexDirection: "row",
									alignItems: "center",
									justifyContent: "flex-start",
									gap: 12,
									background: HOME_CARD,
									border: "1px solid rgba(255,255,255,0.1)",
									boxShadow: "0 4px 16px rgba(0,0,0,0.35)",
									opacity: isOnline ? 1 : 0.55,
									cursor: isOnline ? "pointer" : "not-allowed",
								}}
								onClick={() => goToCoachTab()}
							>
								<div
									style={{
										width: 42,
										height: 42,
										borderRadius: 12,
										background: "#0a0a0b",
										display: "flex",
										alignItems: "center",
										justifyContent: "center",
										flexShrink: 0,
										alignSelf: "center",
										border: "1px solid rgba(255,255,255,0.06)",
									}}
								>
									<Brain size={22} strokeWidth={2.2} color={HOME_RED} aria-hidden />
								</div>
								<div
									style={{
										display: "flex",
										flexDirection: "column",
										alignItems: "flex-start",
										justifyContent: "center",
										gap: 3,
										flex: "1 1 auto",
										minWidth: 0,
										alignSelf: "stretch",
									}}
								>
									<div
										style={{
											fontWeight: 800,
											color: "#fff",
											fontSize: "0.95rem",
											lineHeight: 1.15,
											letterSpacing: "-0.01em",
											margin: 0,
											padding: 0,
										}}
									>
										AI Coach
									</div>
									<div
										style={{
											fontSize: "0.72rem",
											fontWeight: 500,
											color: "#9ca3af",
											lineHeight: 1.2,
											margin: 0,
											padding: 0,
										}}
									>
										{isOnline ? "Chat with your log" : "Needs internet"}
									</div>
								</div>
							</button>
						</div>

						<div className="mb-3">
							<div className="d-flex justify-content-between align-items-center mb-3">
								<h2
									style={{
										fontFamily: HOOPS_HERO_DISPLAY_FONT,
										fontSize: "1.2rem",
										fontWeight: 400,
										color: "#ffffff",
										margin: 0,
										letterSpacing: "0.12em",
										textTransform: "uppercase",
									}}
								>
									Season stats
								</h2>
								<button
									type="button"
									className="btn btn-link btn-sm p-0 text-decoration-none d-flex align-items-center gap-0"
									style={{ fontSize: "0.78rem", fontWeight: 700, color: HOME_RED }}
									onClick={() => setActiveTab("profile")}
								>
									View All
									<ChevronRight size={16} strokeWidth={2.5} aria-hidden />
								</button>
							</div>
							<div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
								<HomeStatCell
									Icon={Trophy}
									label="Record"
									value={seasonStats.record}
									iconColor={HOME_RED}
									valueColor={HOME_RED}
								/>
								<HomeStatCell
									Icon={Target}
									label="Avg Points"
									value={seasonStats.avgPts.toFixed(1)}
									iconColor={HOME_YELLOW}
									valueColor={HOME_YELLOW}
								/>
								<HomeStatCell
									Icon={TrendingUp}
									label="Win Streak"
									value={seasonStats.winStreak}
									iconColor={HOME_GREEN}
									valueColor={HOME_GREEN}
								/>
								<HomeStatCell
									Icon={Zap}
									label="Best Score"
									value={seasonStats.bestScore}
									iconColor={HOME_BLUE}
									valueColor={HOME_BLUE}
								/>
							</div>
						</div>

						<div className="mb-3">
							<div className="d-flex justify-content-between align-items-center mb-3">
								<h2
									style={{
										fontFamily: HOOPS_HERO_DISPLAY_FONT,
										fontSize: "1.2rem",
										fontWeight: 400,
										color: "#ffffff",
										margin: 0,
										letterSpacing: "0.12em",
										textTransform: "uppercase",
									}}
								>
									Last 3 games
								</h2>
								<button
									type="button"
									className="btn btn-link btn-sm p-0 text-decoration-none d-flex align-items-center gap-0"
									style={{ fontSize: "0.78rem", fontWeight: 700, color: HOOPS_RECENT_LIST_LINK }}
									onClick={() => setActiveTab("games")}
								>
									All Games
									<ChevronRight size={16} strokeWidth={2.5} aria-hidden />
								</button>
							</div>
							{gamesLoading ? (
								<p className="small mb-0" style={{ color: "#9ca3af" }}>
									<Spinner animation="border" size="sm" className="me-2" />
									Loading…
								</p>
							) : recentHomeGames.length === 0 ? (
								<div
									style={{
										...gameEntryCardStyle,
										background: "rgba(0,0,0,0.25)",
										textAlign: "center",
										padding: "1.35rem 1rem",
									}}
								>
									<HoopsGameHistoryEmptyState className="mb-0" />
								</div>
							) : (
								<ul className="list-unstyled mb-0 ps-0 d-flex flex-column gap-2">
									{recentHomeGames.map((g) => recentHomeGameRow(g))}
								</ul>
							)}
						</div>

						{!gamesLoading && games.length < HOOPS_AI_COACH_HOME_UNLOCK_GAMES && (
							<div
								style={{
									...homePanelStyle,
									border: `1px solid rgba(255, 59, 92, 0.35)`,
									marginBottom: 0,
								}}
							>
								<div className="d-flex align-items-center gap-2 mb-2">
									<Brain size={17} strokeWidth={2.2} color={HOME_RED} aria-hidden />
									<span
										style={{
											fontSize: "0.65rem",
											fontWeight: 800,
											letterSpacing: "0.12em",
											color: HOME_RED,
										}}
									>
										AI COACH INSIGHT
									</span>
								</div>
								<p style={{ color: "#ffffff", fontSize: "0.88rem", lineHeight: 1.5, marginBottom: 14 }}>
									{!isOnline
										? "AI Coach and personalized improvement tips need an internet connection. You can still log and review games offline."
										: games.length === 0
											? "Log games to unlock AI Coach — ask questions using your stats and history."
											: `Log ${HOOPS_AI_COACH_HOME_UNLOCK_GAMES - games.length} more game${
													HOOPS_AI_COACH_HOME_UNLOCK_GAMES - games.length === 1 ? "" : "s"
												} to unlock personalized improvement tips — then open AI Coach for deeper help.`}
								</p>
								<div className="d-flex justify-content-end">
									<button
										type="button"
										className="btn btn-link p-0 text-decoration-none d-flex align-items-center gap-0"
										style={{ color: HOME_RED, fontWeight: 700, fontSize: "0.88rem" }}
										onClick={() => goToCoachTab()}
									>
										Discuss with AI Coach
										<ChevronRight size={18} strokeWidth={2.5} aria-hidden />
									</button>
								</div>
							</div>
						)}

						{!gamesLoading && games.length >= HOOPS_AI_COACH_HOME_UNLOCK_GAMES && (
							<div className="mb-3">
								<div className="mb-3">
									<h2
										style={{
											fontFamily: HOOPS_HERO_DISPLAY_FONT,
											fontSize: "1.2rem",
											fontWeight: 400,
											color: "#ffffff",
											margin: 0,
											letterSpacing: "0.12em",
											textTransform: "uppercase",
										}}
									>
										Improvements
									</h2>
								</div>
								{!isOnline ? (
									<div
										style={{
											...gameEntryCardStyle,
											padding: "1rem 1.1rem",
										}}
									>
										<p className="small mb-0" style={{ color: "#e5e7eb", lineHeight: 1.5 }}>
											Personalized improvement tips are unavailable while you&apos;re offline. Connect to
											the internet to see today&apos;s suggestions and use AI Coach.
										</p>
									</div>
								) : (
									<>
								<p
									className="small mb-0"
									style={{ color: "#94a3b8", fontSize: "0.72rem", lineHeight: 1.45, marginBottom: 0 }}
								>
									Three ideas for today — new picks tomorrow.
								</p>
								<div
									aria-hidden
									style={{
										color: "#94a3b8",
										fontSize: "0.72rem",
										lineHeight: 1.45,
										marginBottom: 0,
									}}
								>
									&nbsp;
								</div>
								<ul className="list-unstyled mb-0 ps-0 d-flex flex-column gap-2">
									{hoopsHomeImprovementTips.map((tip) => {
										const Icon = hoopsTipIconForCategory(tip.categoryKey);
										const accent = tip.priority === "MEDIUM";
										const iconColor = accent ? HOOPS_TIP_AMBER : "#8b949e";
										const circleBg = accent ? "rgba(255, 184, 0, 0.12)" : "rgba(139, 148, 158, 0.1)";
										const circleBorder = accent ? "rgba(255, 184, 0, 0.35)" : "rgba(139, 148, 158, 0.22)";
										const badgeBg = accent ? "rgba(255, 184, 0, 0.16)" : "rgba(139, 148, 158, 0.12)";
										const badgeBorder = accent ? "rgba(255, 184, 0, 0.4)" : "rgba(139, 148, 158, 0.25)";
										return (
											<li
												key={tip.categoryKey}
												style={{ ...gameEntryCardStyle, listStyle: "none" }}
												role="article"
												aria-label={`${tip.title}. ${tip.body}`}
											>
												<div className="d-flex align-items-start gap-2" style={{ minWidth: 0 }}>
													<div
														className="flex-shrink-0 d-flex align-items-center justify-content-center"
														style={{
															width: 44,
															height: 44,
															borderRadius: "50%",
															background: circleBg,
															border: `1px solid ${circleBorder}`,
														}}
														aria-hidden
													>
														<Icon size={20} strokeWidth={2.2} color={iconColor} />
													</div>
													<div className="flex-grow-1 min-w-0">
														<div
															className="d-flex align-items-center gap-2 flex-wrap"
															style={{ marginBottom: 2 }}
														>
															<span
																style={{
																	fontSize: "0.58rem",
																	fontWeight: 800,
																	letterSpacing: "0.07em",
																	padding: "3px 8px",
																	borderRadius: 8,
																	backgroundColor: badgeBg,
																	color: iconColor,
																	border: `1px solid ${badgeBorder}`,
																}}
															>
																{tip.priority}
															</span>
															<span
																style={{
																	fontSize: "0.62rem",
																	fontWeight: 600,
																	letterSpacing: "0.1em",
																	color: "#8b949e",
																}}
															>
																{tip.categoryLabel}
															</span>
														</div>
														<div
															style={{
																marginTop: 6,
																fontSize: "0.875rem",
																fontWeight: 700,
																color: "#f8fafc",
																lineHeight: 1.3,
															}}
														>
															{tip.title}
														</div>
														<div
															style={{
																marginTop: 8,
																fontSize: "0.8rem",
																fontWeight: 400,
																color: "#e5e7eb",
																lineHeight: 1.4,
															}}
														>
															{tip.body}
														</div>
													</div>
												</div>
											</li>
										);
									})}
								</ul>
								<div className="d-flex justify-content-end mt-3">
									<button
										type="button"
										className="btn btn-link p-0 text-decoration-none d-flex align-items-center gap-0"
										style={{ color: HOME_RED, fontWeight: 700, fontSize: "0.88rem" }}
										onClick={() => goToCoachTab()}
									>
										Discuss with AI Coach
										<ChevronRight size={18} strokeWidth={2.5} aria-hidden />
									</button>
								</div>
									</>
								)}
							</div>
						)}
					</>
				)}

				{activeTab === "new-game" && (
					<>
						<h2
							style={{
								fontSize: "1.15rem",
								fontWeight: 800,
								color: "#f8fafc",
								marginTop: 0,
								marginBottom: 6,
								display: "flex",
								alignItems: "center",
								gap: 10,
							}}
						>
							<HoopsNewGamePlusChip surface="onDark" />
							New game
						</h2>
						<p className="small mb-3" style={{ color: "#94a3b8", marginTop: 0 }}>
							Add stats below to log this game.
						</p>
						{newGameForm}
					</>
				)}

				{activeTab === "games" && (
					<>
						<h2
							style={{
								fontFamily: HOOPS_HERO_DISPLAY_FONT,
								fontSize: "1.4rem",
								fontWeight: 400,
								color: "#ffffff",
								marginTop: 24,
								marginBottom: 4,
								display: "flex",
								alignItems: "center",
								gap: 10,
								letterSpacing: "0.12em",
								textTransform: "uppercase",
							}}
						>
							<ClipboardList size={24} strokeWidth={2.2} color="oklch(65% .2 25)" aria-hidden />
							Game history
						</h2>
						<p className="small mb-3" style={{ color: "#94a3b8" }}>
							{games.length} games played
						</p>
						{(() => {
							const showGamesMetaCard = gamesLoading || (games.length === 0 && !gamesLoading);
							return (
								<>
									{showGamesMetaCard && (
										<div style={hoopsCard()}>
											{gamesLoading ? (
												<p className="small mb-0" style={{ color: "#94a3b8" }}>
													<Spinner animation="border" size="sm" className="me-2" />
													Loading…
												</p>
											) : games.length === 0 ? (
												<HoopsGameHistoryEmptyState />
											) : null}
										</div>
									)}
									{games.length > 0 && !gamesLoading && (
										<div
											className={`d-flex flex-column gap-3${showGamesMetaCard ? " mt-2" : ""}`}
										>
											{gamesByMonthYear.map((group) => (
												<section key={group.monthKey} aria-label={group.label}>
													<h3 style={hoopsListSectionHeadingStyle}>
														<Calendar
															size={14}
															strokeWidth={1.3}
															className="flex-shrink-0"
															aria-hidden
														/>
														{group.label}
													</h3>
													<ul className="list-unstyled mb-0 d-flex flex-column gap-2">
														{group.games.map((g) => gameRow(g))}
													</ul>
												</section>
											))}
										</div>
									)}
								</>
							);
						})()}
					</>
				)}

				{activeTab === "coach" && (
					<>
						<div
							className="d-flex align-items-center justify-content-between gap-2"
							style={{ marginTop: 24, marginBottom: 16 }}
						>
							<h2
								style={{
									fontFamily: HOOPS_HERO_DISPLAY_FONT,
									fontSize: "1.4rem",
									fontWeight: 400,
									color: "#ffffff",
									margin: 0,
									display: "flex",
									alignItems: "center",
									gap: 10,
									letterSpacing: "0.12em",
									textTransform: "uppercase",
									minWidth: 0,
								}}
							>
								<Brain size={24} strokeWidth={2.2} color={HOME_RED} aria-hidden />
								AI coach
							</h2>
							<Button
								type="button"
								variant="outline-light"
								size="sm"
								className="flex-shrink-0"
								style={{
									borderRadius: 8,
									borderColor: "rgba(248,250,252,0.2)",
									fontSize: "0.75rem",
									padding: "0.2rem 0.5rem",
								}}
								disabled={aiLoading || !isOnline}
								onClick={() => {
									setChatMessages([]);
									setChatError(null);
								}}
							>
								Clear chat
							</Button>
						</div>

						{!isOnline ? (
							<div style={{ ...hoopsCard(), marginBottom: 0 }}>
								<div className="d-flex align-items-start gap-3">
									<WifiOff size={22} strokeWidth={2.2} className="flex-shrink-0 mt-1" color="#fbbf24" aria-hidden />
									<p className="small mb-0" style={{ color: "#e5e7eb", lineHeight: 1.55 }}>
										AI Coach is unavailable while you&apos;re offline. Your game log is still on this
										device; connect to the internet to chat, get tips, and sync changes to the cloud.
									</p>
								</div>
							</div>
						) : (
						<div className="d-flex flex-column gap-3">
							<section aria-label="Ask the coach">
								<h3 style={hoopsListSectionHeadingStyle}>
									<Sparkles
										size={14}
										strokeWidth={1.3}
										className="flex-shrink-0"
										color="#94a3b8"
										aria-hidden
									/>
									Ask something
								</h3>
								<Form className="mb-0" onSubmit={(e) => void sendChat(e)}>
									<div className="position-relative">
										<Form.Control
											ref={coachChatTextareaRef}
											className="hoops-coach-chat-input"
											as="textarea"
											rows={3}
											placeholder="e.g. What should I work on after last game?"
											value={chatInput}
											onChange={(e) => setChatInput(e.target.value)}
											onKeyDown={(e) => {
												if (e.key !== "Enter") return;
												if (e.shiftKey) return;
												e.preventDefault();
												if (aiLoading || !chatInput.trim()) return;
												void sendChat();
											}}
											style={{
												...inputHoops,
												paddingRight: "2.75rem",
												paddingBottom: "2.75rem",
											}}
											aria-label="Message to AI coach"
										/>
										<Button
											type="submit"
											className="border-0 d-inline-flex align-items-center justify-content-center p-0 position-absolute"
											disabled={aiLoading || !chatInput.trim()}
											style={{
												width: 34,
												height: 34,
												borderRadius: "50%",
												background: HOOPS_PRIMARY_RED_GRADIENT,
												color: "#ffffff",
												flexShrink: 0,
												right: 10,
												bottom: 10,
												zIndex: 2,
											}}
											aria-label="Send message to coach"
										>
											<ArrowDown size={16} strokeWidth={2.4} aria-hidden />
										</Button>
									</div>
								</Form>
							</section>

							<section aria-label="Conversation" style={{ paddingTop: "1.25rem" }}>
								<h3 style={hoopsListSectionHeadingStyle}>
									<MessageSquare
										size={14}
										strokeWidth={1.3}
										className="flex-shrink-0"
										color="#94a3b8"
										aria-hidden
									/>
									Conversation
								</h3>
								<ul className="list-unstyled mb-0 d-flex flex-column gap-2">
									{chatError ? (
										<li
											style={{ ...gameEntryCardStyle, listStyle: "none" }}
											role="alert"
										>
											<p className="small mb-0 text-warning">{chatError}</p>
										</li>
									) : null}
									{aiLoading ? (
										<li style={{ ...gameEntryCardStyle, listStyle: "none" }}>
											<div
												className="d-flex align-items-center gap-2 small mb-0"
												style={{ color: "#94a3b8" }}
											>
												<Spinner animation="border" size="sm" role="status" />
												Coach is thinking…
											</div>
										</li>
									) : null}
									{chatMessages
										.map((m, i) => ({ m, i }))
										.reverse()
										.map(({ m, i }) => (
											<li
												key={i}
												style={{ ...gameEntryCardStyle, listStyle: "none" }}
											>
												<div className="d-flex flex-column gap-1" style={{ minWidth: 0 }}>
													<span
														style={{
															fontSize: "0.65rem",
															fontWeight: 800,
															letterSpacing: "0.1em",
															color:
																m.role === "user"
																	? "rgba(129, 140, 248, 0.95)"
																	: "rgba(167, 139, 250, 0.95)",
														}}
													>
														{m.role === "user" ? "YOU" : "COACH"}
													</span>
													<div
														style={{
															fontSize: "0.875rem",
															color: "#e5e7eb",
															lineHeight: 1.45,
															wordBreak: "break-word",
														}}
														dangerouslySetInnerHTML={{ __html: hoopsCoachRichTextHtml(m.content) }}
													></div>
												</div>
											</li>
										))}
									{chatMessages.length === 0 && !chatError ? (
										<li style={{ listStyle: "none" }}>
											<p className="small mb-0" style={{ color: "#94a3b8", lineHeight: 1.55 }}>
												No messages yet — use the box above to say hi or ask for a drill.
											</p>
										</li>
									) : null}
								</ul>
							</section>
						</div>
						)}
					</>
				)}

				{activeTab === "profile" && (
					<>
						<h2
							style={{
								fontFamily: HOOPS_HERO_DISPLAY_FONT,
								fontSize: "1.4rem",
								fontWeight: 400,
								color: "#ffffff",
								marginTop: 24,
								marginBottom: 16,
								display: "flex",
								alignItems: "center",
								gap: 10,
								letterSpacing: "0.12em",
								textTransform: "uppercase",
							}}
						>
							<UserRound size={24} strokeWidth={2.2} color={NAV_CORAL} aria-hidden />
							Profile
						</h2>

						<div className="d-flex flex-column gap-3">
							<ProfileSummaryBar
								wins={profileAggregates.wins}
								losses={profileAggregates.losses}
								winRatePct={profileAggregates.winRatePct}
							/>

							<section aria-label="Season averages">
								<h3 style={hoopsListSectionHeadingStyle}>
									<BarChart3
										size={14}
										strokeWidth={1.3}
										className="flex-shrink-0"
										color="#94a3b8"
										aria-hidden
									/>
									Season averages
								</h3>
								<div style={{ ...hoopsCard(), marginBottom: 0 }}>
									<div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
										<ProfileSeasonAvgTile
											label="Points"
											value={profileAggregates.avgPts.toFixed(1)}
											valueColor={HOME_RED}
										/>
										<ProfileSeasonAvgTile
											label="Rebounds"
											value={profileAggregates.avgReb.toFixed(1)}
											valueColor={HOME_BLUE}
										/>
										<ProfileSeasonAvgTile
											label="Assists"
											value={profileAggregates.avgAst.toFixed(1)}
											valueColor={HOME_GREEN}
										/>
										<ProfileSeasonAvgTile
											label="Steals"
											value={profileAggregates.avgStl.toFixed(1)}
											valueColor={HOME_YELLOW}
										/>
										<ProfileSeasonAvgTile
											label="Blocks"
											value={profileAggregates.avgBlk.toFixed(1)}
											valueColor="#a855f7"
										/>
										<ProfileSeasonAvgTile
											label="Total points"
											value={profileAggregates.totalPoints}
											valueColor={HOME_RED}
										/>
									</div>
								</div>
							</section>

							<section aria-label="Shooting percentages">
								<h3 style={hoopsListSectionHeadingStyle}>
									<Crosshair
										size={14}
										strokeWidth={1.3}
										className="flex-shrink-0"
										color="#94a3b8"
										aria-hidden
									/>
									Shooting
								</h3>
								<div style={{ ...hoopsCard(), marginBottom: 0 }}>
									<div className="d-flex justify-content-between align-items-start gap-1 pt-1">
										<ProfileShootingRing
											label="FG%"
											pct={profileAggregates.fgPct}
											strokeColor={HOME_RED}
										/>
										<ProfileShootingRing
											label="3PT%"
											pct={profileAggregates.threePct}
											strokeColor={HOME_BLUE}
										/>
										<ProfileShootingRing
											label="FT%"
											pct={profileAggregates.ftPct}
											strokeColor={HOME_YELLOW}
										/>
									</div>
								</div>
							</section>

							<section aria-label="Personal records">
								<h3 style={hoopsListSectionHeadingStyle}>
									<Award
										size={14}
										strokeWidth={1.3}
										className="flex-shrink-0"
										color="#94a3b8"
										aria-hidden
									/>
									Personal records
								</h3>
								<div style={{ ...hoopsCard(), marginBottom: 0, padding: "0.35rem 1rem 0.65rem" }}>
									{(
										[
											{
												Icon: Flame,
												label: "Most points",
												value: profileAggregates.mostPts,
												iconColor: "#fecaca",
											},
											{
												Icon: TrendingUp,
												label: "Most rebounds",
												value: profileAggregates.mostReb,
												iconColor: "#93c5fd",
											},
											{
												Icon: Medal,
												label: "Most assists",
												value: profileAggregates.mostAst,
												iconColor: "#fde68a",
											},
											{
												Icon: Zap,
												label: "Most steals",
												value: profileAggregates.mostStl,
												iconColor: "#fcd34d",
											},
											{
												Icon: Trophy,
												label: "Most blocks",
												value: profileAggregates.mostBlk,
												iconColor: "#e9d5ff",
											},
											{
												Icon: Target,
												label: "Biggest win margin",
												value: profileAggregates.biggestWinMargin,
												iconColor: "#fca5a5",
											},
										] as const
									).map((row, i, arr) => (
										<div
											key={row.label}
											style={{
												borderBottom:
													i < arr.length - 1 ? "1px solid rgba(248,250,252,0.06)" : undefined,
											}}
										>
											<ProfilePersonalRecordRow
												Icon={row.Icon}
												label={row.label}
												value={row.value}
												iconColor={row.iconColor}
											/>
										</div>
									))}
								</div>
							</section>

							<section aria-label="Game data backup">
								<h3 style={hoopsListSectionHeadingStyle}>
									<ClipboardList
										size={14}
										strokeWidth={1.3}
										className="flex-shrink-0"
										color="#94a3b8"
										aria-hidden
									/>
									Game data
								</h3>
								<div style={{ ...hoopsCard(), marginBottom: 0 }}>
									<p className="small mb-3 mt-0" style={{ color: "#94a3b8", lineHeight: 1.5 }}>
										Export or import your log. Format matches{" "}
										<code style={{ fontSize: "0.7rem", color: "#cbd5e1" }}>{`{ version, games }`}</code>.
									</p>
									{profileBackupRow}
								</div>
							</section>

							<section aria-label="Account">
								<h3 style={hoopsListSectionHeadingStyle}>
									<UserRound
										size={14}
										strokeWidth={1.3}
										className="flex-shrink-0"
										color="#94a3b8"
										aria-hidden
									/>
									Account
								</h3>
								<div style={{ ...hoopsCard(), marginBottom: 0 }}>
									<p className="small mb-3 mt-0" style={{ color: "#94a3b8", lineHeight: 1.5 }}>
										Signed in as{" "}
										<span style={{ color: "#e2e8f0", fontWeight: 600 }}>{hoopsAccountLabel}</span> (email +
										PIN). Only your games are stored for this account.
									</p>
									<Button
										variant="outline-light"
										size="sm"
										style={{ borderRadius: 10, borderColor: "rgba(248,250,252,0.2)", color: "#e2e8f0" }}
										onClick={() => void signOutHoops()}
									>
										Sign out
									</Button>
								</div>
							</section>
						</div>
					</>
				)}
				</div>
			</div>

			{activeTab !== "new-game" && (
			<nav
				style={{
					position: "fixed",
					bottom: 0,
					left: "50%",
					transform: "translateX(-50%)",
					width: "min(440px, 100%)",
					background: NAV_BAR_BG,
					borderTop: "1px solid rgba(255,255,255,0.06)",
					zIndex: 100,
					boxSizing: "border-box",
					paddingBottom: "calc(10px + env(safe-area-inset-bottom, 0px))",
					paddingTop: 10,
				}}
			>
				<div
					style={{
						display: "flex",
						alignItems: "flex-start",
						justifyContent: "space-between",
						paddingLeft: 6,
						paddingRight: 6,
						gap: 0,
					}}
				>
						<button
							type="button"
							onClick={() => {
								scrollHoopsShellToTop();
								setActiveTab("home");
							}}
							style={{
								flex: 1,
								display: "flex",
								flexDirection: "column",
								alignItems: "center",
								gap: 4,
								border: "none",
								background: "transparent",
								padding: "2px 4px 0",
								color: activeTab === "home" ? NAV_CORAL : NAV_INACTIVE,
								fontSize: "0.65rem",
								fontWeight: 600,
								lineHeight: 1.1,
								maxWidth: 96,
								transition: "color 0.42s cubic-bezier(0, 0, 0.2, 1), transform 0.25s cubic-bezier(0, 0, 0.2, 1)",
							}}
						>
							<Home
								size={24}
								strokeWidth={activeTab === "home" ? 2.35 : 2}
								color={activeTab === "home" ? NAV_CORAL : NAV_INACTIVE}
								aria-hidden
							/>
							<span style={{ whiteSpace: "nowrap" }}>Home</span>
						</button>
						<button
							type="button"
							onClick={() => {
								scrollHoopsShellToTop();
								setActiveTab("games");
							}}
							style={{
								flex: 1,
								display: "flex",
								flexDirection: "column",
								alignItems: "center",
								gap: 4,
								border: "none",
								background: "transparent",
								padding: "2px 4px 0",
								color: activeTab === "games" ? NAV_CORAL : NAV_INACTIVE,
								fontSize: "0.65rem",
								fontWeight: 600,
								lineHeight: 1.1,
								maxWidth: 96,
								transition: "color 0.42s cubic-bezier(0, 0, 0.2, 1), transform 0.25s cubic-bezier(0, 0, 0.2, 1)",
							}}
						>
							<Trophy
								size={24}
								strokeWidth={activeTab === "games" ? 2.35 : 2}
								color={activeTab === "games" ? NAV_CORAL : NAV_INACTIVE}
								aria-hidden
							/>
							<span style={{ whiteSpace: "nowrap" }}>Games</span>
						</button>
						<button
							type="button"
							aria-label="New game"
							onClick={openNewGameTab}
							style={{
								flex: 1,
								display: "flex",
								flexDirection: "column",
								alignItems: "center",
								gap: 4,
								border: "none",
								background: "transparent",
								padding: "2px 4px 0",
								maxWidth: 96,
								transition: "transform 0.3s cubic-bezier(0, 0, 0.2, 1)",
							}}
						>
							<span
								style={{
									width: 48,
									height: 48,
									borderRadius: "50%",
									background: NAV_CORAL,
									border: `3px solid ${NAV_BAR_BG}`,
									display: "flex",
									alignItems: "center",
									justifyContent: "center",
									flexShrink: 0,
									boxShadow:
										activeTab === "new-game"
											? "0 4px 14px rgba(0, 0, 0, 0.45)"
											: "0 3px 10px rgba(0, 0, 0, 0.35)",
									transition:
										"box-shadow 0.52s cubic-bezier(0, 0, 0.2, 1), transform 0.45s cubic-bezier(0, 0, 0.2, 1)",
									transform: activeTab === "new-game" ? "scale(1.06)" : "scale(1)",
								}}
								aria-hidden
							>
								<Plus size={24} strokeWidth={2.6} color="#ffffff" aria-hidden />
							</span>
							<span
								style={{
									fontSize: "0.65rem",
									fontWeight: 600,
									lineHeight: 1.1,
									color: "transparent",
									whiteSpace: "nowrap",
									userSelect: "none",
								}}
								aria-hidden
							>
								New
							</span>
						</button>
						<button
							type="button"
							onClick={() => goToCoachTab()}
							style={{
								flex: 1,
								display: "flex",
								flexDirection: "column",
								alignItems: "center",
								gap: 4,
								border: "none",
								background: "transparent",
								padding: "2px 4px 0",
								color: activeTab === "coach" ? NAV_CORAL : NAV_INACTIVE,
								fontSize: "0.65rem",
								fontWeight: 600,
								lineHeight: 1.1,
								maxWidth: 96,
								transition: "color 0.42s cubic-bezier(0, 0, 0.2, 1), transform 0.25s cubic-bezier(0, 0, 0.2, 1)",
							}}
						>
							<Brain
								size={24}
								strokeWidth={activeTab === "coach" ? 2.35 : 2}
								color={activeTab === "coach" ? NAV_CORAL : NAV_INACTIVE}
								aria-hidden
							/>
							<span style={{ whiteSpace: "nowrap" }}>AI Coach</span>
						</button>
						<button
							type="button"
							onClick={() => {
								scrollHoopsShellToTop();
								setActiveTab("profile");
							}}
							style={{
								flex: 1,
								display: "flex",
								flexDirection: "column",
								alignItems: "center",
								gap: 4,
								border: "none",
								background: "transparent",
								padding: "2px 4px 0",
								color: activeTab === "profile" ? NAV_CORAL : NAV_INACTIVE,
								fontSize: "0.65rem",
								fontWeight: 600,
								lineHeight: 1.1,
								maxWidth: 96,
								transition: "color 0.42s cubic-bezier(0, 0, 0.2, 1), transform 0.25s cubic-bezier(0, 0, 0.2, 1)",
							}}
						>
							<UserRound
								size={24}
								strokeWidth={activeTab === "profile" ? 2.35 : 2}
								color={activeTab === "profile" ? NAV_CORAL : NAV_INACTIVE}
								aria-hidden
							/>
							<span style={{ whiteSpace: "nowrap" }}>Profile</span>
						</button>
				</div>
			</nav>
			)}

			<Modal
				show={!!editTarget}
				onHide={() => !editSaving && setEditTarget(null)}
				centered
				dialogClassName="hoops-edit-game-modal"
				contentClassName="border-0 text-light"
			>
				<Modal.Header closeButton closeVariant="white">
					<div className="d-flex align-items-center gap-2 flex-grow-1 me-2 min-w-0">
						<HoopsNewGamePlusChip surface="onDark" />
						<div className="min-w-0">
							<Modal.Title
								as="div"
								className="mb-0"
								style={{
									fontSize: "1.15rem",
									fontWeight: 800,
									color: "#f8fafc",
									lineHeight: 1.2,
								}}
							>
								Edit game
							</Modal.Title>
							<p className="small text-secondary mb-0 mt-1" style={{ color: "#94a3b8" }}>
								Update stats below for this game.
							</p>
						</div>
					</div>
				</Modal.Header>
				<Form onSubmit={saveEdit}>
					<Modal.Body>
						<HoopsFieldChrome label="Date" htmlFor="hoops-edit-date" useCalendarIcon className="mb-2">
							<Form.Control
								id="hoops-edit-date"
								type="date"
								value={editDate}
								onChange={(e) => setEditDate(e.target.value)}
								onClick={(e) => openNativeDatePicker(e.currentTarget)}
								required
								className="hoops-field-chrome-input hoops-date-input border-0 shadow-none"
								style={{ colorScheme: "dark" }}
							/>
						</HoopsFieldChrome>
						<div className="mt-2">
							<div
								className="mb-2 px-1"
								style={{
									fontSize: "0.62rem",
									fontWeight: 700,
									letterSpacing: "0.1em",
									color: "#64748b",
									textTransform: "uppercase",
								}}
							>
								Final score
							</div>
							<div className="d-flex flex-column" style={{ gap: "0.65rem" }}>
								<HoopsFieldChrome label="My team" htmlFor="hoops-edit-my-team-score" wideLabel stat modal>
									<Form.Control
										id="hoops-edit-my-team-score"
										type="text"
										inputMode="numeric"
										autoComplete="off"
										spellCheck={false}
										value={optionalScoreInputValue(editMyTeamScore)}
										onChange={onOptionalScoreInputChange(setEditMyTeamScore)}
										className="hoops-field-chrome-input hoops-field-chrome-input--no-spinner border-0 shadow-none"
									/>
								</HoopsFieldChrome>
								<HoopsFieldChrome label="Opponent" htmlFor="hoops-edit-opponent-score" wideLabel stat modal>
									<Form.Control
										id="hoops-edit-opponent-score"
										type="text"
										inputMode="numeric"
										autoComplete="off"
										spellCheck={false}
										value={optionalScoreInputValue(editOpponentScore)}
										onChange={onOptionalScoreInputChange(setEditOpponentScore)}
										className="hoops-field-chrome-input hoops-field-chrome-input--no-spinner border-0 shadow-none"
									/>
								</HoopsFieldChrome>
							</div>
						</div>
						<div
							style={{
								marginTop: 14,
								paddingTop: 16,
								borderTop: "1px solid rgba(248, 250, 252, 0.1)",
							}}
						>
							<div
								className="mb-2 px-1"
								style={{
									fontSize: "0.62rem",
									fontWeight: 700,
									letterSpacing: "0.1em",
									color: "#64748b",
									textTransform: "uppercase",
								}}
							>
								Your stats
							</div>
							<div style={{ display: "flex", flexDirection: "column", gap: "0.55rem" }}>
							{(
								[
									["PTS", editPoints, setEditPoints],
									["REB", editRebounds, setEditRebounds],
									["AST", editAssists, setEditAssists],
									["STL", editSteals, setEditSteals],
									["BLK", editBlocks, setEditBlocks],
									["TO", editTurnovers, setEditTurnovers],
									["Min", editMinutes, setEditMinutes],
									["SM", editShotsMade, setEditShotsMade],
									["SA", editShotsAttempted, setEditShotsAttempted],
									["3PM", editThreesMade, setEditThreesMade],
									["3PA", editThreesAttempted, setEditThreesAttempted],
									["FTM", editFreeThrowsMade, setEditFreeThrowsMade],
									["FTA", editFreeThrowsAttempted, setEditFreeThrowsAttempted],
								] as const
							).map(([label, val, setVal]) => (
								<HoopsFieldChrome key={label} label={label} htmlFor={`hoops-edit-stat-${label}`} stat>
									<Form.Control
										id={`hoops-edit-stat-${label}`}
										type="text"
										inputMode="numeric"
										pattern="[0-9]*"
										autoComplete="off"
										spellCheck={false}
										value={String(val)}
										onChange={onNonNegIntChange(setVal)}
										className="hoops-field-chrome-input hoops-field-chrome-input--no-spinner border-0 shadow-none"
									/>
								</HoopsFieldChrome>
							))}
							</div>
						</div>
						<div
							style={{
								marginTop: 14,
								paddingTop: 16,
								borderTop: "1px solid rgba(248, 250, 252, 0.1)",
							}}
						>
							<div
								className="mb-1 px-1"
								style={{
									fontSize: "0.62rem",
									fontWeight: 700,
									letterSpacing: "0.1em",
									color: "#64748b",
									textTransform: "uppercase",
								}}
							>
								Played with
							</div>
							<div className="d-flex flex-column gap-2">
							{editTeammateSlots.map((row, i) => {
								const isLast = i === editTeammateSlots.length - 1;
								return (
									<HoopsFieldChrome key={row.id} label={`P${i + 1}`} htmlFor={`hoops-edit-teammate-${row.id}`}>
										<div className="hoops-field-chrome-slot hoops-teammate-slot d-flex align-items-center min-w-0">
											<Form.Control
												id={`hoops-edit-teammate-${row.id}`}
												value={row.value}
												onChange={(e) => {
													const v = e.target.value;
													setEditTeammateSlots((prev) =>
														prev.map((r) => (r.id === row.id ? { ...r, value: v } : r)),
													);
												}}
												placeholder="Name"
												className="hoops-field-chrome-input border-0 shadow-none flex-grow-1"
												style={{ minWidth: 0 }}
											/>
											<div className="hoops-teammate-row-actions" role="group" aria-label="Player row actions">
												{i > 0 && (
													<button
														type="button"
														className="hoops-teammate-row-btn"
														aria-label={`Remove player ${i + 1}`}
														onClick={() =>
															setEditTeammateSlots((prev) =>
																prev.filter((r) => r.id !== row.id),
															)
														}
													>
														<Minus size={16} strokeWidth={2.25} color="#cbd5e1" aria-hidden />
													</button>
												)}
												{isLast && (
													<button
														type="button"
														className="hoops-teammate-row-btn"
														aria-label="Add another player"
														onClick={() =>
															setEditTeammateSlots((prev) => [
																...prev,
																{ id: randomUuid(), value: "" },
															])
														}
													>
														<Plus size={16} strokeWidth={2.25} color="#cbd5e1" aria-hidden />
													</button>
												)}
											</div>
										</div>
									</HoopsFieldChrome>
								);
							})}
							</div>
						</div>
						<HoopsResultPick value={editResult} onChange={setEditResult} className="mt-2" />
						<HoopsFieldChrome label="Notes" htmlFor="hoops-edit-notes" multiline className="mt-2">
							<Form.Control
								id="hoops-edit-notes"
								as="textarea"
								rows={3}
								value={editNotes}
								onChange={(e) => setEditNotes(e.target.value)}
								className="hoops-field-chrome-input hoops-field-chrome-textarea border-0 shadow-none"
							/>
						</HoopsFieldChrome>
					</Modal.Body>
					<Modal.Footer className="flex-column border-0 gap-2">
						<button
							type="submit"
							className="w-100 d-inline-flex align-items-center justify-content-center gap-2 hoops-save-season-btn"
							style={{
								borderRadius: 9999,
								padding: "14px 22px",
								fontWeight: 600,
								fontSize: "0.95rem",
								letterSpacing: "-0.01em",
								backgroundColor: "#2c2c2e",
								border: "1px solid rgba(255, 255, 255, 0.16)",
								color: "#ffffff",
								boxShadow: "none",
								cursor: editSaving ? "not-allowed" : "pointer",
							}}
							disabled={editSaving}
						>
							{editSaving ? (
								<>
									<Spinner animation="border" size="sm" className="text-light" role="status" />
									<span>Saving…</span>
								</>
							) : (
								<span className="d-inline-flex align-items-center gap-3">
									<span>Save changes</span>
									<ChevronRight size={20} strokeWidth={2.35} color="currentColor" aria-hidden />
								</span>
							)}
						</button>
						<button
							type="button"
							className="w-100 border-0 bg-transparent py-2"
							style={{ color: "#94a3b8", fontWeight: 600, fontSize: "0.9rem" }}
							onClick={() => setEditTarget(null)}
							disabled={editSaving}
						>
							Cancel
						</button>
						<button
							type="button"
							className="w-100 border-0 bg-transparent py-2 text-danger"
							style={{ fontWeight: 600, fontSize: "0.9rem" }}
							onClick={deleteGameFromEditModal}
							disabled={editSaving}
						>
							Delete game
						</button>
					</Modal.Footer>
				</Form>
			</Modal>
		</div>
	);
};

export default BasketballLabsApp;
