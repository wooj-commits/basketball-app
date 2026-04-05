// Labs export — Basketball App (basketball)
require("dotenv").config();
const express = require("express");
const cors = require("cors");
const {
	basketballOpenRouterChat,
	basketballPublicConfig,
	basketballPinRegister,
} = require("./controllers/basketballLabsController");

const PORT = Number(process.env.PORT) || 4000;
/** Listen on all interfaces so phones on the same Wi‑Fi can reach http://YOUR_LAN_IP:4000 */
const HOST = process.env.HOST || "0.0.0.0";
const PROJECT = {
  "name": "Basketball App",
  "slug": "basketball-app",
  "status": "active",
  "createdAt": "2026-03-27T07:43:17.765382+00:00",
  "workbenchProjectId": "9ea864e6-4261-42c5-a561-892c0fb85d6f"
};

const app = express();
// `origin: true` reflects the request origin (required when clients use credentials on some routes).
app.use(
	cors({
		origin: true,
		credentials: true,
		methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
		allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
	}),
);
app.use(express.json());

app.get("/api/health", (_req, res) => {
	res.json({ ok: true, service: "basketball-app-server" });
});

app.get("/api/project", (_req, res) => {
	res.json({
		name: PROJECT.name,
		slug: PROJECT.slug,
		status: PROJECT.status,
		createdAt: PROJECT.createdAt,
		workbenchProjectId: PROJECT.workbenchProjectId,
	});
});

app.get("/api/labs/basketball/public-config", basketballPublicConfig);

app.post("/api/labs/basketball/pin-register", basketballPinRegister);

app.post("/api/labs/basketball/openrouter/chat", basketballOpenRouterChat);

app.use((_req, res) => res.status(404).json({ error: "Not found" }));

app.listen(PORT, HOST, () => {
	console.log(`[basketball-app-server] listening on http://localhost:${PORT} (also http://<this-machine-LAN-ip>:${PORT} when HOST=${HOST})`);
});
