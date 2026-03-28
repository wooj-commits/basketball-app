/** Strip trailing slashes so `${base}/api/...` never becomes `//api/...` (Express 404). */
const normalizeApiBase = (raw: string | undefined): string => {
  if (raw === undefined || raw === null) return "";
  const s = String(raw).trim();
  if (s === "" || s === "undefined") return "";
  return s.replace(/\/+$/, "");
};

// Determine the apiBaseURL for the environment
export const determineApiBaseUrl = () => {
  const mode = import.meta.env.MODE;
  switch (mode) {
    case "production":
    case "staging": {
      const primary = normalizeApiBase(import.meta.env.VITE_API_BASE_URL);
      if (primary) return primary;
      // Hoops-only / alternate deploys sometimes omit the standard name; avoids relative /api on static hosts (Vercel SPA → HTML).
      return normalizeApiBase(import.meta.env.VITE_BASKETBALL_API_BASE_URL);
    }
    default:
      return "";
  }
};

/** Join API origin and path for fetch (always single slash between base and path). */
export const buildApiUrl = (path: string): string => {
  const base = determineApiBaseUrl();
  const p = path.startsWith("/") ? path : `/${path}`;
  if (!base) return p;
  return `${base}${p}`;
};
