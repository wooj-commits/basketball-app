/* Hoops SW v2 — bump when debugging cached API URL issues. Minimal SW for installability; no offline cache. */
self.addEventListener("install", (event) => {
	event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
	event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {});
