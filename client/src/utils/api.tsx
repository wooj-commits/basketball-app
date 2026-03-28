/** Strip trailing slashes so `${base}/api/...` never becomes `//api/...` (Express 404). */
const normalizeApiBase = (raw: string | undefined): string => {
  if (raw === undefined || raw === null) return "";
  const s = String(raw).trim();
  if (s === "" || s === "undefined") return "";
  return s.replace(/\/+$/, "");
};

function metaApiBase(): string {
  if (typeof document === "undefined") return "";
  const v = document.querySelector('meta[name="hoops-api-base"]')?.getAttribute("content")?.trim();
  return normalizeApiBase(v);
}

/**
 * When the UI is opened over plain HTTP on this machine or your LAN, assume the Express API
 * listens on port 4000 on the same host. Fixes “Registration failed (404)” when `dist/` is
 * served by a static server (no `/api` proxy). Only `http:` pages (not https) to avoid mixed-content blocks.
 */
function inferHttpSameHostApiBase(): string {
  if (typeof window === "undefined") return "";
  const { protocol, hostname } = window.location;
  if (protocol !== "http:") return "";
  if (hostname === "localhost" || hostname === "127.0.0.1") {
    return `http://${hostname}:4000`;
  }
  if (/^(192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.test(hostname)) {
    return `http://${hostname}:4000`;
  }
  return "";
}

/**
 * API origin for fetch() calls. If empty, URLs are relative (`/api/...`) — Vite `server.proxy` /
 * `preview.proxy` must forward `/api` to Express. Set `VITE_API_BASE_URL` for production HTTPS
 * deploys, or `hoops-api-base` meta in index.html, or rely on same-host :4000 inference (HTTP only).
 */
export const determineApiBaseUrl = () => {
  const fromEnv =
    normalizeApiBase(import.meta.env.VITE_API_BASE_URL) ||
    normalizeApiBase(import.meta.env.VITE_BASKETBALL_API_BASE_URL);
  if (fromEnv) return fromEnv;
  const fromMeta = metaApiBase();
  if (fromMeta) return fromMeta;
  return inferHttpSameHostApiBase();
};

/** Join API origin and path for fetch (always single slash between base and path). */
export const buildApiUrl = (path: string): string => {
  const base = determineApiBaseUrl();
  const p = path.startsWith("/") ? path : `/${path}`;
  if (!base) return p;
  return `${base}${p}`;
};
