/**
 * Rule-based “win tactics” / improvement tips derived from logged games.
 * Used on the home screen (10+ games) and as extra context for the AI coach.
 */

export type HoopsTipCategoryKey = "offense" | "defense" | "strength" | "conditioning" | "mental";

export type HoopsImprovementTipPriority = "HIGH" | "MEDIUM" | "LOW";

export type HoopsImprovementTip = {
	categoryKey: HoopsTipCategoryKey;
	categoryLabel: string;
	title: string;
	body: string;
	priority: HoopsImprovementTipPriority;
};

type GameShape = {
	points: number;
	rebounds: number;
	assists: number;
	steals: number;
	blocks: number;
	turnovers: number;
	minutes: number;
	shotsMade: number;
	shotsAttempted: number;
	threesMade: number;
	threesAttempted: number;
	freeThrowsMade: number;
	freeThrowsAttempted: number;
	result: string;
};

type AggShape = {
	decided: number;
	winRatePct: number;
	avgPts: number;
	avgReb: number;
	avgAst: number;
	avgStl: number;
	avgBlk: number;
	fgPct: number | null;
	threePct: number | null;
	ftPct: number | null;
};

const priorityRank: Record<HoopsImprovementTipPriority, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };

function hashDayKey(dayKey: string): number {
	let h = 2166136261;
	for (let i = 0; i < dayKey.length; i++) {
		h ^= dayKey.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return h >>> 0;
}

function mulberry32(seed: number) {
	return function () {
		let t = (seed += 0x6d2b79f5);
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function seededShuffle<T>(arr: T[], rand: () => number): T[] {
	const a = [...arr];
	for (let i = a.length - 1; i > 0; i--) {
		const j = Math.floor(rand() * (i + 1));
		[a[i], a[j]] = [a[j], a[i]];
	}
	return a;
}

function mergeTipsByCategory(tips: HoopsImprovementTip[]): Map<HoopsTipCategoryKey, HoopsImprovementTip> {
	const m = new Map<HoopsTipCategoryKey, HoopsImprovementTip>();
	for (const t of tips) {
		const cur = m.get(t.categoryKey);
		if (!cur || priorityRank[t.priority] < priorityRank[cur.priority]) m.set(t.categoryKey, t);
	}
	return m;
}

const GENERIC_TIPS: HoopsImprovementTip[] = [
	{
		categoryKey: "offense",
		categoryLabel: "Offense",
		title: "Quality shots over volume",
		body: "Track rim vs mid-range attempts; more paint touches and kick-out threes often lift efficiency without raising shot count.",
		priority: "LOW",
	},
	{
		categoryKey: "defense",
		categoryLabel: "Defense",
		title: "Slide early, contest late",
		body: "Beat drivers to the spot; a vertical contest without reaching cuts fouls and still pressures the shot.",
		priority: "LOW",
	},
	{
		categoryKey: "strength",
		categoryLabel: "Strength",
		title: "Single-leg stability",
		body: "Split squats or single-leg hinges 2×/week carry over to finishing through contact and holding your stance.",
		priority: "LOW",
	},
	{
		categoryKey: "conditioning",
		categoryLabel: "Conditioning",
		title: "Repeat sprint rhythm",
		body: "8–10 sprints on a 1:2 work:rest ratio (e.g. 12s on, 24s off) once a week mirrors late-game bursts.",
		priority: "LOW",
	},
	{
		categoryKey: "mental",
		categoryLabel: "Mindset",
		title: "Next-play reset",
		body: "After a turnover or bad call, use a short cue (touch shorts, one breath) before the next possession starts.",
		priority: "LOW",
	},
];

const CATEGORY_ORDER: HoopsTipCategoryKey[] = ["offense", "defense", "strength", "conditioning", "mental"];

export function buildHoopsWinTacticsFromLoggedGames(games: GameShape[], a: AggShape): HoopsImprovementTip[] {
	const out: HoopsImprovementTip[] = [...GENERIC_TIPS];
	const n = games.length;
	if (n === 0) return out;

	let totalTo = 0;
	let totalMin = 0;
	for (const g of games) {
		totalTo += g.turnovers;
		totalMin += g.minutes;
	}
	const avgTo = totalTo / n;
	const avgMin = totalMin / n;

	if (a.fgPct !== null && a.fgPct < 42) {
		out.push({
			categoryKey: "offense",
			categoryLabel: "Offense",
			title: "Lift field-goal efficiency",
			body: `Your season FG% is about ${a.fgPct.toFixed(0)}%. Prioritize rim touches, transition hoops, and catch-and-shoot threes off drive kicks before contested pull-ups.`,
			priority: "HIGH",
		});
	}
	if (a.threePct !== null && a.threePct < 30 && games.some((g) => g.threesAttempted > 0)) {
		out.push({
			categoryKey: "offense",
			categoryLabel: "Offense",
			title: "Sharpen three-point selection",
			body: `Three-point accuracy is near ${a.threePct.toFixed(0)}%. Trim early-clock shots; relocate after penetration and shoot in rhythm off quick passes.`,
			priority: "MEDIUM",
		});
	}
	if (a.ftPct !== null && a.ftPct < 68 && games.some((g) => g.freeThrowsAttempted > 0)) {
		out.push({
			categoryKey: "offense",
			categoryLabel: "Offense",
			title: "Own the stripe",
			body: `Free throws are around ${a.ftPct.toFixed(0)}%. One steady pre-shot routine in practice (same dribbles, same breath) carries into games.`,
			priority: "MEDIUM",
		});
	}
	if (a.avgAst < 2.5) {
		out.push({
			categoryKey: "offense",
			categoryLabel: "Offense",
			title: "Kick out of advantages",
			body: "Averages under ~3 assists often mean drives die at the help. Practice spray-outs from the paint and skips when the tag comes early.",
			priority: "MEDIUM",
		});
	}
	if (avgTo >= 3.5) {
		out.push({
			categoryKey: "offense",
			categoryLabel: "Ball security",
			title: "Trim live-ball turnovers",
			body: `About ${avgTo.toFixed(1)} turnovers per outing adds up. Two-feet finishes, fewer mid-air passes, and jump stops in traffic cut the worst giveaways.`,
			priority: "HIGH",
		});
	}
	if (a.avgReb < 4) {
		out.push({
			categoryKey: "defense",
			categoryLabel: "Rebounding",
			title: "Hit first on the glass",
			body: "Low rebound totals often come from watching flight. On shots, find a body, then pursue — first contact wins most 50/50 balls.",
			priority: "MEDIUM",
		});
	}
	if (a.avgStl + a.avgBlk < 1.2) {
		out.push({
			categoryKey: "defense",
			categoryLabel: "Defense",
			title: "Hands and contests",
			body: "Swipe less, deflect more in lanes, and contest without fouling. Activity shows up in deflections before steals on the sheet.",
			priority: "LOW",
		});
	}
	if (a.decided >= 5 && a.winRatePct < 48) {
		out.push({
			categoryKey: "mental",
			categoryLabel: "Compete",
			title: "Win the possession battles",
			body: "Tight games swing on 50/50 balls and O-boards. Pick two effort stats each outing (O-boards, deflections) and log them.",
			priority: "MEDIUM",
		});
	}
	if (a.avgBlk < 0.4 && a.avgReb >= 4) {
		out.push({
			categoryKey: "strength",
			categoryLabel: "Strength",
			title: "Explosive help-side contests",
			body: "Low blocks often reflect timing more than height. Bounds and core anti-extension work help you load and jump under control.",
			priority: "LOW",
		});
	}
	if (avgMin >= 28) {
		out.push({
			categoryKey: "conditioning",
			categoryLabel: "Conditioning",
			title: "Fourth-quarter legs",
			body: "Heavy minutes mean pacing practice: end sessions with game-speed down-and-backs or baseline touch-and-goes to protect burst late.",
			priority: "MEDIUM",
		});
	}

	return out;
}

export function pickDailyHoopsImprovementTips(all: HoopsImprovementTip[], dayKey: string): HoopsImprovementTip[] {
	const byCat = mergeTipsByCategory(all);
	const rand = mulberry32(hashDayKey(dayKey));
	const cats = seededShuffle([...CATEGORY_ORDER], rand);
	const picked: HoopsImprovementTip[] = [];
	for (const c of cats) {
		const t = byCat.get(c);
		if (t) picked.push(t);
		if (picked.length >= 3) break;
	}
	return picked.slice(0, 3);
}

export function formatHomeImprovementTipsForAiContext(tips: HoopsImprovementTip[], dayKey: string): string {
	if (tips.length === 0) return "";
	const lines = tips.map(
		(t, i) => `${i + 1}. [${t.categoryLabel} | ${t.priority}] ${t.title}: ${t.body}`
	);
	return `Daily improvement focus (${dayKey}):\n${lines.join("\n")}`;
}
