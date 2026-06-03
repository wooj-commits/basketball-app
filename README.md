# Basketball App (Labs export)

This archive is a **standalone** copy of the **Basketball / Hoops** integration from Work Bench (real UI + local API proxy), not an empty scaffold.

## Layout

- `client/` — Vite + React + TypeScript (same Labs UI as Work Bench, with a small `api` helper for API URLs)
- `server/` — Express with the Labs routes (`/api/labs/...`) from the Work Bench server (AI coach uses OpenRouter; set `OPENROUTER_API_KEY` or `LABS_BASKETBALL_OPENROUTER_API_KEY` in `.env`)
### Bundled assets & data

- `client/src/assets/basketball-labs-hero.webp` — home hero image (local file; works offline and in production without a CDN).
- `client/src/assets/hoops-login-bg.png` — Hoops sign-in background.
- `server/data/hooptactics_basketball_strategies.json` — HoopTactics strategy index read by the coach API; keep it next to the server or the reference context will be empty.
- `server/migrations/basketball_hoops_supabase.sql` — run in a dedicated Supabase project; set `VITE_BASKETBALL_SUPABASE_*` in `client/.env`, enable Email, and API `BASKETBALL_SUPABASE_*` for pin-register (email + PIN).

## Quick start

Terminal 1 — API:

```bash
cd server
npm install
npm start
```

Terminal 2 — UI:

```bash
cd client
npm install
npm run dev
```

Open the URL Vite prints (e.g. http://localhost:5173). Vite proxies `/api/*` to http://localhost:4000.

## iOS app (Capacitor)

The React client is wrapped as a **native iOS shell** (WKWebView) with [Capacitor](https://capacitorjs.com/). You keep the same UI and Supabase logic; the phone runs the built web bundle inside an Xcode project.

### Prerequisites (on your Mac)

- **Xcode** from the App Store (with iOS platform + command-line tools).
- **CocoaPods**: `brew install cocoapods` (Capacitor’s `cap add ios` uses it).

### One-time: add the iOS project

From the repo root:

```bash
cd client
npm install
npm run build
npx cap add ios
npx cap sync ios
```

Or after `client/ios` exists, from the repo root:

```bash
npm run ios:sync
npm run ios:open
```

That opens **Xcode**. Pick your **Team** under Signing & Capabilities, choose your **iPhone**, and Run (▶).

### API URL on a real iPhone

`localhost` on the phone is **not** your Mac. Before `npm run build` / `npm run cap:sync`, set production env vars so the bundle talks to a reachable API (deploy the Express server or use your Mac’s LAN IP with care):

Create `client/.env.production` (not committed; mirror `client/.env.example`) with at least:

- `VITE_API_BASE_URL` — `https://…` origin of your API (recommended), or `http://192.168.x.x:4000` for same-Wi‑Fi testing (HTTP may require extra App Transport Security tweaks in Xcode).
- `VITE_BASKETBALL_SUPABASE_URL` and `VITE_BASKETBALL_SUPABASE_ANON_KEY` — same values you use for web.

Then rebuild: `npm run cap:sync` from `client` (or `npm run ios:sync` from the repo root).

### App ID / name

Edit `client/capacitor.config.ts` (`appId`, `appName`) before shipping to TestFlight or the App Store.

### Xcode Cloud

See **[client/ios/App/XCODE_CLOUD.md](client/ios/App/XCODE_CLOUD.md)**. Set the workflow **scheme to `MyHoopDay`**, not `Pods-MyHoopDay` (App Store Connect → Xcode Cloud → Workflow → Edit). Use path `client/ios/App` and workspace `App.xcworkspace`.

## New GitHub repository

1. Unzip this archive and `cd` into the project folder (`client/` and `server/` should be visible).
2. Run `npm run install:all` (or install in `client/` and `server/` separately as above).
3. `git init`, then `git add .` and `git commit -m "Initial commit"`.
4. Create an empty repository on GitHub, add it as `origin`, and `git push -u origin main` (or `master`).
5. Do **not** commit `.env` files with API keys — use `server/.env.example` as a template.

## Security

API keys may be present in `server/*LabsController.js` as in Work Bench. **Do not publish** this zip or expose the server publicly without removing or rotating keys.

## Work Bench

Registered with id `9ea864e6-4261-42c5-a561-892c0fb85d6f`, created `2026-03-27T07:43:17.765382+00:00`.
