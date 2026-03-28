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
