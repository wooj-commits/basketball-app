/**
 * Labs ZIP export — calls the bundled Express server (same origin via Vite proxy).
 * No Work Bench / Supabase dependency.
 */
export async function authFetch(
	path: string,
	options: RequestInit = {},
): Promise<Response> {
	const base = String(import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/+$/, "");
	const p = path.startsWith("/") ? path : `/${path}`;
	const url = base ? `${base}${p}` : p;

	const headers = new Headers(options.headers as HeadersInit);
	if (!headers.has("Content-Type")) {
		headers.set("Content-Type", "application/json");
	}

	return fetch(url, { ...options, headers, credentials: "include" });
}
