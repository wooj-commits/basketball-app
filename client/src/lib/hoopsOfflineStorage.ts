const PREFIX = "hoops_offline_v1";

function snapshotKey(userId: string): string {
	return `${PREFIX}_snap_${userId}`;
}

function pendingKey(userId: string): string {
	return `${PREFIX}_pend_${userId}`;
}

/** Queued mutations not yet confirmed on Supabase. */
export type HoopsPendingOp =
	| { type: "insert"; game: unknown }
	| { type: "update"; game: unknown }
	| { type: "delete"; id: string };

export function readGamesSnapshot(userId: string): unknown[] | null {
	try {
		const raw = localStorage.getItem(snapshotKey(userId));
		if (!raw) return null;
		const p = JSON.parse(raw) as unknown;
		if (!Array.isArray(p)) return null;
		return p;
	} catch {
		return null;
	}
}

export function writeGamesSnapshot(userId: string, games: unknown[]): void {
	try {
		localStorage.setItem(snapshotKey(userId), JSON.stringify(games));
	} catch {
		/* quota or private mode */
	}
}

export function readPendingOps(userId: string): HoopsPendingOp[] {
	try {
		const raw = localStorage.getItem(pendingKey(userId));
		if (!raw) return [];
		const p = JSON.parse(raw) as unknown;
		if (!Array.isArray(p)) return [];
		const out: HoopsPendingOp[] = [];
		for (const item of p) {
			if (!item || typeof item !== "object") continue;
			const o = item as Record<string, unknown>;
			const t = o.type;
			if (t === "insert" && "game" in o) {
				out.push({ type: "insert", game: o.game });
			} else if (t === "update" && "game" in o) {
				out.push({ type: "update", game: o.game });
			} else if (t === "delete" && typeof o.id === "string" && o.id) {
				out.push({ type: "delete", id: o.id });
			}
		}
		return out;
	} catch {
		return [];
	}
}

export function writePendingOps(userId: string, ops: HoopsPendingOp[]): void {
	try {
		if (ops.length === 0) {
			localStorage.removeItem(pendingKey(userId));
			return;
		}
		localStorage.setItem(pendingKey(userId), JSON.stringify(ops));
	} catch {
		/* ignore */
	}
}

export function appendPendingOp(userId: string, op: HoopsPendingOp): void {
	const next = readPendingOps(userId);
	next.push(op);
	writePendingOps(userId, next);
}

export function clearHoopsOfflineStorage(userId: string): void {
	try {
		localStorage.removeItem(snapshotKey(userId));
		localStorage.removeItem(pendingKey(userId));
	} catch {
		/* ignore */
	}
}
