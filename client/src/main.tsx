import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.tsx";
import "bootstrap/dist/css/bootstrap.min.css";
import "./basketball-labs.css";
import "./index.css";

/** Lets Chromium treat the site as installable (manifest + SW); no offline cache. */
if (import.meta.env.PROD && "serviceWorker" in navigator) {
	window.addEventListener("load", () => {
		const url = `${import.meta.env.BASE_URL}sw.js`;
		void navigator.serviceWorker.register(url).catch(() => {});
	});
}

ReactDOM.createRoot(document.getElementById("root")!).render(
	<React.StrictMode>
		<App />
	</React.StrictMode>,
);
