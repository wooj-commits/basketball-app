import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
	// Relative paths so the production bundle loads inside Capacitor’s WebView (capacitor://).
	base: "./",
	plugins: [react()],
	server: {
		proxy: {
			"/api": { target: "http://localhost:4000", changeOrigin: true },
		},
	},
	preview: {
		proxy: {
			"/api": { target: "http://localhost:4000", changeOrigin: true },
		},
	},
});
