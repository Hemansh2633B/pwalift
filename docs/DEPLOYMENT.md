# Pawlift Deployment

## Topology

**Single economical service.** The Node server (`server/index.ts`) serves both the built SPA (`dist/`) and the API (`/api/*`) on one port — one process, one SQLite file, no managed database required. Ideal for free tiers (Fly.io, Railway, Render, a small VM, or a container in any VPS).

```
Browser ──▶ Node server (port 8787)
             ├── /api/*      Express routes (docs/API.md) → SQLite (node:sqlite)
             └── /*          dist/ SPA with production CSP headers
```

Development is two processes: `npm run server:dev` (API on 8787) + `npm run dev` (vite on 5173, proxying `/api`). The frontend **auto-detects** the backend: reachable → backend mode; unreachable → local demo mode, so a static-only deployment (GitHub Pages style) still works fully as a local-demo experience.

## Environment variables

| Variable | Default | Notes |
| --- | --- | --- |
| `PORT` | `8787` | Server listen port |
| `DB_PATH` | `data/pawlift.db` | SQLite file (created on boot); `:memory:` supported |
| `SETTLE_TTL_MS` | `2500` | Pending → simulated delay of the demo processor |
| `ALLOW_DEMO_RESET` | `true` (dev) / `false` (Docker) | Gates `POST /api/demo/reset` |
| `CORS_ORIGIN` | — | Set only when the SPA is hosted on another origin |
| `DIST_DIR` | `./dist` | Set empty (`DIST_DIR=`) to run API-only |
| `LOG_LEVEL` | `info` | Structured JSON log verbosity (`debug`, `info`, `warn`, `error`) |
| `ADMIN_TOKEN` | — | ≥16 chars; enables `GET /api/admin/security-events` (Bearer). Unset ⇒ the endpoint reports `403 admin_disabled` rather than failing open |
| `VITE_API_BASE_URL` (client build) | `/api` | Only needed for split hosting |
| `VITE_DISABLE_BACKEND` (client build) | — | `1` forces local demo mode (static hosting) |

No credentials or payment secrets are required or used — the demo has no payment provider and the model artifact is a public static file. `ADMIN_TOKEN` is an operator visibility token for abuse-decision logs, never a user credential; a value shorter than 16 characters is ignored (fail-closed). Failed admin attempts are throttled server-side (20 per 10 min). Operational rule: **schema migrations are append-only and applied at boot** — never edit an already-deployed migration; fix forward with a new version (`docs/SECURITY_AUDIT.md §5`).

## Docker

```bash
docker build -t pawlift .
docker run -p 8787:8787 -v pawlift-data:/app/data pawlift
# health check
curl http://localhost:8787/api/health
```

Multi-stage build: `npm ci` → `npm run build` (typecheck + vite + esbuild server bundle) → runtime image with production dependencies only. `ALLOW_DEMO_RESET=false` is baked into the image; pass `-e ALLOW_DEMO_RESET=true` for a throwaway demo container.

## Fly.io (example)

```bash
fly launch --no-deploy          # generates fly.toml (internal_port 8787)
fly volumes create pawlift_data --size 1
fly deploy
```
Mount the volume at `/app/data` (see fly.toml `[mounts]`) so the ledger survives deploys.

## Railway / Render / any container host

Point the service at the Dockerfile; set the health-check path to `/api/health`; attach a persistent disk at `/app/data` where available. A 256 MB instance is sufficient for demonstration traffic.

## Static-only hosting (no backend)

`VITE_DISABLE_BACKEND=1 npm run build` → deploy `dist/` to any static host. The app runs in local demonstration mode (localStorage persistence, client-side abuse heuristics); this is the Phase 1 behaviour and is honest about it in the UI.

## Production CSP

The server ships `Content-Security-Policy` on HTML responses (`server/app.ts` → `SPA_CSP`): `script-src 'self' 'wasm-unsafe-eval'` (onnxruntime-web), `img-src 'self' data: blob:` (prepared photos + card previews), `connect-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`, plus `nosniff` and `Referrer-Policy` on every response. This completes BACKLOG-001 for the production path; the vite dev server intentionally has no CSP (HMR requires it) and is never exposed publicly.

## Monitoring

- `GET /api/health` → `{ ok, version, uptimeSec }` for liveness checks.
- The server logs one line per request (method, path, status, ms) and logs unexpected errors with `[pawlift-api]` prefix. Nothing user-identifying is logged (device ids are pseudonymous UUIDs).
