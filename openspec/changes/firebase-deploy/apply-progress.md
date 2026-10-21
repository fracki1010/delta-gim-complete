# Apply Progress: Firebase Hosting + Cloud Run Deployment

## Slice 1 — API Prefix + Container (PR 1)

- **Branch**: `feat/firebase-deploy-1-api-container` (stacked-to-main, created from `main`)
- **Mode**: Standard (Strict TDD `false`; tests additive per `openspec/config.yaml`)
- **Boundary**: starts from clean `main`; ends with a runnable image and a green
  `npm test`. Slice 2 (firebase.json, `.firebaserc`, `scripts/deploy.sh`, lazy
  routes, Rolldown chunk groups) is intentionally NOT implemented.
- **Review budget**: ~285 changed code lines, under the 400-line target.

## Completed Tasks

### Phase 1: Prefix contract

- [x] 1.1 `delta-gim-backend/src/config/env.ts`: `API_BASE_PATH` (default `/api`, `''` ok, no trailing slash); production rejects `COOKIE_SECURE !== true` and wildcard `CORS_ORIGIN`.
- [x] 1.2 `src/app.ts`: `apiBasePath?` in `BuildAppOptions`; single auth + invitations mount; `/health` at root.
- [x] 1.3 `src/modules/health/`: `getReady` (200 if `isDatabaseReady()`, else 503) + root `GET /ready`.
- [x] 1.4 `src/server.ts`: `listen(env.PORT, '0.0.0.0')`; 10 s forced exit on `SIGTERM`.
- [x] 1.5 `tests/setup.ts`: `API_BASE_PATH=''` for legacy root-path suites.
- [x] 1.6 `tests/unit/env.test.ts`: normalization + production strictness.
- [x] 1.7 `tests/integration/api-prefix.test.ts`: `/api/auth/me`→401, `/auth/me`→404, empty prefix, probes.
- [x] 1.8 `delta-gim-backend/.env.example`: document `API_BASE_PATH`.
- [x] 1.9 `delta-gim-front-end/vite.config.ts`: drop the `/api` strip rewrite; keep target and `changeOrigin`.

### Phase 2: Container

- [x] 2.1 `delta-gim-backend/Dockerfile`: three Node 22-slim stages, root context, `npm ci --omit=dev -w delta-gim-backend`, non-root, `CMD node dist/server.js`.
- [x] 2.2 `delta-gim-backend/Dockerfile.dockerignore`: exclude VCS, env, tests, frontend, docs, dist, node_modules.
- [x] 2.3 Verify: `docker build -f delta-gim-backend/Dockerfile .`; run with `PORT`; `/health` 200; non-root; exit <10 s.

## Files Changed

| File | Action | What Was Done |
|------|--------|---------------|
| `delta-gim-backend/src/config/env.ts` | Modified | Added `API_BASE_PATH` normalization (default `/api`, empty allowed) and production `superRefine` rejecting insecure cookies and wildcard origins. |
| `delta-gim-backend/src/app.ts` | Modified | `apiBasePath?` option; feature routers mounted exactly once; `/health` and `/ready` stay at the root. |
| `delta-gim-backend/src/modules/health/health.controller.ts` | Modified | Added `getReady` (200 ready / 503 not ready). |
| `delta-gim-backend/src/server.ts` | Modified | Binds `0.0.0.0`; 10 s forced-exit guard on `SIGTERM`. |
| `delta-gim-backend/tests/setup.ts` | Modified | `API_BASE_PATH=''` keeps legacy suites on root paths. |
| `delta-gim-backend/tests/unit/env.test.ts` | Modified | Added prefix normalization and production strictness cases. |
| `delta-gim-backend/tests/integration/api-prefix.test.ts` | Created | Supertest coverage: prefixed 401, unprefixed 404, no double mount, root probes, empty prefix, 503 readiness. |
| `delta-gim-backend/.env.example` | Modified | Documents `API_BASE_PATH` (default and empty-prefix behavior). |
| `delta-gim-front-end/vite.config.ts` | Modified | Dev proxy forwards `/api` unchanged (dev/prod parity). |
| `delta-gim-backend/Dockerfile` | Created | Three stages (`builder`, `deps`, `runtime`), Node 22-slim, non-root, `$PORT`, `SIGTERM`, production deps only. |
| `delta-gim-backend/Dockerfile.dockerignore` | Created | Root-context exclusions: VCS, local tooling, OpenSpec docs, frontend, tests, env files, logs, dist, node_modules. |

## Verification Evidence

| Check | Command | Result |
|-------|---------|--------|
| Backend tests | `npm test -w delta-gim-backend` | 11 files / 93 tests passed |
| Focused new tests | `npx vitest run tests/integration/api-prefix.test.ts tests/unit/env.test.ts` | 25 tests passed |
| Typecheck | `npm run typecheck -w delta-gim-backend` | Clean |
| Frontend typecheck | `npm run typecheck -w delta-gim-front-end` | Clean |
| Lint | `npm run lint -w delta-gim-backend` | Clean |
| Format | `npx prettier --check ...` | Clean |
| Image build | `docker build -f delta-gim-backend/Dockerfile -t delta-gim-backend:slice1 .` | Success |
| Runtime probes | container + `mongo:7`, `PORT=8080` | `/health` 200, `/ready` 200, `/api/auth/me` 401 JSON, `/auth/me` 404 JSON |
| Non-root | `docker exec delta-api id` | `uid=1000(node)` |
| Production deps only | image inspection | `/app/node_modules` 40 MB, 132 packages; no `vitest`, no `typescript`; no `.ts` sources, no `.env`/logs |
| Missing port | run without `PORT` | Exit code 1 with `PORT` named in validation issues |
| Graceful stop | `docker stop` | Exit code 0 in ~211 ms (below the 10 s grace) |

## Deviations from Design

None — implementation matches the design. `getReady` is exported from the health
controller and mounted directly on the app root, as the design snippet shows.

## Issues Found

None.

## Remaining Tasks (Slice 2 — not started)

- [ ] 3.1–3.5 Hosting config (`firebase.json`, `.firebaserc`, `scripts/deploy.sh`, `.gitignore`).
- [ ] 4.1–4.7 Frontend delivery (lazy routes, Rolldown chunk groups, size check, frontend env and configuration error).
- [ ] 5.1–5.2 Deployment runbook and full verification.

## Status

12/12 slice-1 tasks complete. Ready for slice verification and slice 2.
