/** Strip trailing slashes so `${base}/api/...` never becomes `//api/...` (Express 404). */
const normalizeApiBase = (raw: string | undefined): string => {
  if (raw === undefined || raw === null) return "";
  const s = String(raw).trim();
  if (s === "" || s === "undefined") return "";
  return s.replace(/\/+$/, "");
};

/**
 * API origin for fetch() calls. If empty, URLs are relative (`/api/...`) — Vite `server.proxy` / `preview.proxy`
 * must forward `/api` to the Express app. Set `VITE_API_BASE_URL` (any mode) to call the API directly.
 */
export const determineApiBaseUrl = () => {
  const primary = normalizeApiBase(import.meta.env.VITE_API_BASE_URL);
  if (primary) return primary;
  return normalizeApiBase(import.meta.env.VITE_BASKETBALL_API_BASE_URL);
};

/** Join API origin and path for fetch (always single slash between base and path). */
export const buildApiUrl = (path: string): string => {
  const base = determineApiBaseUrl();
  const p = path.startsWith("/") ? path : `/${path}`;
  if (!base) return p;
  return `${base}${p}`;
};
