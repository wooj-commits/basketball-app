/* Minimal service worker — enables “Install app” / PWA install prompts on Chromium; no offline caching. */
self.addEventListener("install", (event) => {
	event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
	event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {});
