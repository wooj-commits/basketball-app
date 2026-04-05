function trimEnv(raw: string | undefined): string {
  if (raw === undefined || raw === null) return "";
  const s = String(raw).trim();
  if (s === "" || s === "undefined") return "";
  return s;
}

/** Hoops Express lives on your own host; *.supabase.co is the DB/Auth API, not pin-register. */
function isSupabaseProjectHost(hostname: string): boolean {
  return hostname.toLowerCase().endsWith(".supabase.co");
}

/** Supabase anon key / service JWT is often pasted into VITE_API_BASE_URL by mistake. */
function looksLikeJwtOrSupabaseKeyBlob(s: string): boolean {
  const t = s.trim();
  if (t.startsWith("sb_publishable_") || t.startsWith("sb_secret_")) return true;
  if (t.length < 50) return false;
  const parts = t.split(".");
  if (parts.length < 3) return false;
  if (/^[A-Za-z0-9_-]+$/.test(parts[0]) && parts[0].startsWith("eyJ")) return true;
  return false;
}

/** Strip trailing slashes so `${base}/api/...` never becomes `//api/...` (Express 404). */
const normalizeApiBase = (raw: string | undefined): string => {
  const s = trimEnv(raw);
  if (!s) return "";
  if (looksLikeJwtOrSupabaseKeyBlob(s)) return "";
  let out = s.replace(/\/+$/, "");
  try {
    const u = new URL(out.includes("://") ? out : `https://${out}`);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    if (isSupabaseProjectHost(u.hostname)) return "";
    // Mis-copy: base must be origin only; paths already include `/api/labs/...`.
    if (/^\/api\/?$/.test(u.pathname)) {
      return u.origin.replace(/\/+$/, "");
    }
    if (u.pathname === "/" || u.pathname === "") {
      return u.origin.replace(/\/+$/, "");
    }
    return u.origin.replace(/\/+$/, "");
  } catch {
    return "";
  }
};

/** Safe text for errors (never echo JWTs pasted as “URL”). */
export function formatHoopsApiUrlForError(url: string): string {
  const t = url.trim();
  if (looksLikeJwtOrSupabaseKeyBlob(t) || /eyJ[A-Za-z0-9_-]+\.eyJ/.test(t)) {
    return "(invalid — VITE_API_BASE_URL is probably set to your Supabase anon key; use your Express API URL instead)";
  }
  if (t.length > 96) return `${t.slice(0, 40)}…${t.slice(-28)}`;
  return t;
}

/** True for normal browser tabs; false for Capacitor (`capacitor:`), `file:`, etc. */
function isHttpOrHttpsPage(): boolean {
  if (typeof window === "undefined") return true;
  const p = window.location.protocol;
  return p === "http:" || p === "https:";
}

function metaApiBase(): string {
  if (typeof document === "undefined") return "";
  const v = document.querySelector('meta[name="hoops-api-base"]')?.getAttribute("content")?.trim();
  return normalizeApiBase(v);
}

/** Optional runtime override (e.g. inject in index.html after deploy without rebuilding). */
function runtimeWindowApiBase(): string {
  if (typeof window === "undefined") return "";
  const w = window as Window & { __HOOPS_API_BASE__?: string };
  return normalizeApiBase(w.__HOOPS_API_BASE__);
}

function isLikelyStaticFrontendHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h.endsWith(".vercel.app") ||
    h.endsWith(".netlify.app") ||
    h.endsWith(".github.io") ||
    h.endsWith(".pages.dev") ||
    h.endsWith(".web.app") ||
    h.endsWith(".cloudfront.net")
  );
}

function isPrivateLanHostname(hostname: string): boolean {
  if (hostname === "localhost" || hostname === "127.0.0.1") return false;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname)) return true;
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname)) return true;
  return /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(hostname);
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
  if (isPrivateLanHostname(hostname)) {
    return `http://${hostname}:4000`;
  }
  return "";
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
  // Workbench: Vite dev + real browser → relative `/api/...` + server.proxy (APP_API_BASE_URL).
  // Capacitor / file / custom schemes must use an absolute API origin (baked VITE_* or meta), never `/api` on that origin (404).
  if (import.meta.env.DEV && isHttpOrHttpsPage()) {
    return "";
  }
  const fromEnv =
    normalizeApiBase(import.meta.env.VITE_API_BASE_URL) ||
    normalizeApiBase(import.meta.env.VITE_BASKETBALL_API_BASE_URL);
  const adjustedEnv = adjustLocalhostApiBaseForDevice(fromEnv);
  if (adjustedEnv) return adjustedEnv;
  const fromMeta = metaApiBase();
  if (fromMeta) return adjustLocalhostApiBaseForDevice(fromMeta);
  const fromWindow = runtimeWindowApiBase();
  if (fromWindow) return adjustLocalhostApiBaseForDevice(fromWindow);
  if (!isHttpOrHttpsPage()) {
    return "";
  }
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
 * When `fetch` throws `TypeError` (mixed content, private-network blocks, DNS, offline, strict CORS).
 */
export function describeHoopsRegisterNetworkFailure(): string {
  const base = determineApiBaseUrl();
  const healthPath = buildApiUrl("/api/health");
  const healthUrl = formatHoopsApiUrlForError(healthPath);
  const bits: string[] = [];
  if (typeof window !== "undefined" && healthPath.startsWith("/") && window.location.protocol === "https:") {
    bits.push(
      "Requests use relative /api on this host; most static https hosts have no API. Set VITE_API_BASE_URL to your Express https origin and redeploy the frontend.",
    );
  }
  if (typeof window !== "undefined" && window.location.protocol === "https:" && base) {
    try {
      const u = new URL(base);
      if (u.protocol === "http:") {
        bits.push(
          "Mixed content: this page is https but your API URL uses http — the browser will block it. Use an https:// API URL (TLS in front of Express) in VITE_API_BASE_URL and rebuild.",
        );
      }
      if (isPrivateLanHostname(u.hostname)) {
        bits.push(
          "The API URL points at a private LAN IP; a public https site usually cannot reach it. Deploy Express on a public URL (e.g. Railway/Render) and set VITE_API_BASE_URL to that https origin.",
        );
      }
    } catch {
      /* ignore */
    }
  }
  bits.push(`Verify the server is running: open ${healthUrl} in a new tab (expect JSON {"ok":true}).`);
  return bits.join(" ");
}

/**
 * Explains misconfiguration before register/coach calls (production / installed PWA / phone).
 * In Vite dev, relative `/api` is proxied — no message.
 */
export function getHoopsApiBaseIssueMessage(): string | null {
  if (import.meta.env.DEV && isHttpOrHttpsPage()) return null;
  if (typeof window === "undefined") return null;
  const rawApiBase =
    trimEnv(import.meta.env.VITE_API_BASE_URL) ||
    trimEnv(import.meta.env.VITE_BASKETBALL_API_BASE_URL);
  if (/supabase\.co/i.test(rawApiBase)) {
    return "VITE_API_BASE_URL must be your Express (Node) server URL where you deployed server/, not https://….supabase.co. Supabase’s URL belongs only in VITE_BASKETBALL_SUPABASE_URL. Fix the env var, rebuild, and redeploy the frontend.";
  }
  const base = determineApiBaseUrl();
  const { protocol, hostname } = window.location;

  if (protocol !== "http:" && protocol !== "https:" && !base) {
    return "This WebView uses a custom URL scheme (e.g. Capacitor). Set VITE_API_BASE_URL in client/.env to your API (use your computer’s LAN IP and port 4000, e.g. http://192.168.1.10:4000, not localhost on a phone), run npm run build, then cap sync / reinstall.";
  }

  if (protocol === "https:") {
    if (!base) {
      return "Production (HTTPS): no API origin in this build. Add VITE_API_BASE_URL (full URL of your Express API, e.g. https://hoops-api.railway.app) to your host’s build environment (Vercel/Netlify: Project Settings → Environment Variables → Production), then trigger a new deploy. Local: put it in client/.env.production and run npm run build.";
    }
    try {
      const u = new URL(base);
      if (u.hostname === "localhost" || u.hostname === "127.0.0.1") {
        return "The API is set to localhost, which will not work from your phone or from this HTTPS page. Deploy the Express server (npm run server stack) and set VITE_API_BASE_URL to that server’s https:// URL, then rebuild the client.";
      }
      if (u.protocol !== "https:") {
        return "This page is HTTPS but VITE_API_BASE_URL uses http://. Browsers block that. Serve the API over HTTPS or use an https:// API URL in client/.env and rebuild.";
      }
      if (
        u.origin === window.location.origin &&
        isLikelyStaticFrontendHost(window.location.hostname)
      ) {
        return "VITE_API_BASE_URL points at this static site’s origin. Static hosts do not serve POST /api/labs/basketball/pin-register. Set VITE_API_BASE_URL to your separate Express API URL (deploy the server/ folder), rebuild the client, and redeploy.";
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
