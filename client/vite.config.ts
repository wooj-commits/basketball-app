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
		react(),
		{
			name: "inject-hoops-api-meta",
			transformIndexHtml(html: string) {
				return html.replace(
					/<meta name="hoops-api-base" content="" \/>/,
					`<meta name="hoops-api-base" content="${apiBase}" />`,
				);
			},
		},
	],
	server: {
		proxy: {
			"/api": { target: apiProxyTarget, changeOrigin: true },
		},
	},
	preview: {
		proxy: {
			"/api": { target: apiProxyTarget, changeOrigin: true },
		},
	},
	};
});
