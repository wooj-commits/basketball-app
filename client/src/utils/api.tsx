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

function isPrivateLanHostname(hostname: string): boolean {
  if (hostname === "localhost" || hostname === "127.0.0.1") return false;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname)) return true;
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname)) return true;
  return /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(hostname);
}

/**
 * If `.env` says `http://localhost:4000` but the page is opened from another device via your LAN IP
 * (e.g. iPhone at http://192.168.1.10:5173), `localhost` would target the phone — use the page hostname instead.
 */
function adjustLocalhostApiBaseForDevice(fromEnv: string): string {
  const normalized = normalizeApiBase(fromEnv);
  if (!normalized || typeof window === "undefined") return normalized;
  let envHost = "";
  try {
    envHost = new URL(normalized).hostname;
  } catch {
    return normalized;
  }
  if (envHost !== "localhost" && envHost !== "127.0.0.1") return normalized;
  const pageHost = window.location.hostname;
  if (pageHost === "localhost" || pageHost === "127.0.0.1") return normalized;
  if (!isPrivateLanHostname(pageHost)) return normalized;
  return `http://${pageHost}:4000`;
}

/**
 * API origin for fetch() calls. If empty, URLs are relative (`/api/...`) — Vite `server.proxy` /
 * `preview.proxy` must forward `/api` to Express. Set `VITE_API_BASE_URL` for production HTTPS
 * deploys, or `hoops-api-base` meta in index.html, or rely on same-host :4000 inference (HTTP only).
 */
export const determineApiBaseUrl = () => {
  // Same as Spark Workbench client: Vite dev always uses relative `/api/...` and vite.config proxy
  // to Express (see APP_API_BASE_URL). Avoids pin-register 404 when absolute :4000 URLs bypass dev.
  if (import.meta.env.DEV) {
    return "";
  }
  const fromEnv =
    normalizeApiBase(import.meta.env.VITE_API_BASE_URL) ||
    normalizeApiBase(import.meta.env.VITE_BASKETBALL_API_BASE_URL);
  const adjustedEnv = adjustLocalhostApiBaseForDevice(fromEnv);
  if (adjustedEnv) return adjustedEnv;
  const fromMeta = metaApiBase();
  if (fromMeta) return adjustLocalhostApiBaseForDevice(fromMeta);
  return inferHttpSameHostApiBase();
};

/** Join API origin and path for fetch (always single slash between base and path). */
export const buildApiUrl = (path: string): string => {
  const base = determineApiBaseUrl();
  const p = path.startsWith("/") ? path : `/${path}`;
  if (!base) return p;
  return `${base}${p}`;
};

/**
 * Explains misconfiguration before register/coach calls (production / installed PWA / phone).
 * In Vite dev, relative `/api` is proxied — no message.
 */
export function getHoopsApiBaseIssueMessage(): string | null {
  if (import.meta.env.DEV) return null;
  if (typeof window === "undefined") return null;
  const base = determineApiBaseUrl();
  const { protocol, hostname } = window.location;

  if (protocol === "https:") {
    if (!base) {
      return "This install uses HTTPS but no API URL was baked in. Add VITE_API_BASE_URL=https://your-api.example.com to client/.env, run npm run build, then reinstall or hard-refresh the app (clear site data if needed).";
    }
    try {
      const u = new URL(base);
      if (u.hostname === "localhost" || u.hostname === "127.0.0.1") {
        return "The API is set to localhost, which will not work from your phone or from this HTTPS page. Deploy the Express server (npm run server stack) and set VITE_API_BASE_URL to that server’s https:// URL, then rebuild the client.";
      }
      if (u.protocol !== "https:") {
        return "This page is HTTPS but VITE_API_BASE_URL uses http://. Browsers block that. Serve the API over HTTPS or use an https:// API URL in client/.env and rebuild.";
      }
    } catch {
      return null;
    }
    return null;
  }

  if (!base && protocol === "http:" && hostname !== "localhost" && hostname !== "127.0.0.1") {
    return "Could not infer your API URL. Add VITE_API_BASE_URL=http://THIS_DEVICE_IP:4000 to client/.env (use your computer’s LAN IP), rebuild, and make sure npm run server is running (it listens on all interfaces by default).";
  }

  return null;
}
