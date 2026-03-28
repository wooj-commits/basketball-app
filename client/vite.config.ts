import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, process.cwd(), ["VITE_", "APP_"]);
	const apiBase = (
		env.VITE_API_BASE_URL?.trim() ||
		env.VITE_BASKETBALL_API_BASE_URL?.trim() ||
		""
	).replace(/"/g, "&quot;");
	const apiProxyTarget =
		env.APP_API_BASE_URL?.trim() || "http://localhost:4000";

	return {
	// Relative paths so the production bundle loads inside Capacitor’s WebView (capacitor://).
	base: "./",
	plugins: [
		{
			name: "hoops-prod-api-url-reminder",
			configResolved(config) {
				if (config.command !== "build" || mode !== "production") return;
				const prodEnv = loadEnv("production", process.cwd(), ["VITE_"]);
				const api = (
					prodEnv.VITE_API_BASE_URL ||
					prodEnv.VITE_BASKETBALL_API_BASE_URL ||
					""
				).trim();
				if (!api) {
					config.logger.warn(
						"\n\x1b[33m[Hoops]\x1b[0m Production build: VITE_API_BASE_URL is unset. " +
							"HTTPS deploys (Vercel, Netlify, …) will POST to /api on the frontend host and get 404 unless you add same-origin rewrites. " +
							"Set VITE_API_BASE_URL to your deployed Express API origin in the host’s build env, then rebuild.\n",
					);
				}
			},
		},
		react(),
		{
			name: "inject-hoops-api-meta",
			transformIndexHtml(html: string) {
				const injected = `<meta name="hoops-api-base" content="${apiBase}" />`;
				return html
					.replace(
						/<meta\s+name="hoops-api-base"\s+content=""\s*\/>/i,
						injected,
					)
					.replace(
						/<meta\s+name="hoops-api-base"\s+content="">/i,
						injected,
					);
			},
		},
	],
	server: {
		proxy: {
			"/api": {
				target: apiProxyTarget,
				changeOrigin: true,
				secure: false,
			},
		},
	},
	preview: {
		proxy: {
			"/api": {
				target: apiProxyTarget,
				changeOrigin: true,
				secure: false,
			},
		},
	},
	};
});
