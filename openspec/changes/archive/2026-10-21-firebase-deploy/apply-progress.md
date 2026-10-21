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

## Slice 2 — Hosting + Frontend Delivery (PR 2)

- **Branch**: `feat/firebase-deploy-2-hosting-frontend` (stacked on `feat/firebase-deploy-1-api-container`)
- **Mode**: Standard (Strict TDD `false`; tests additive per `openspec/config.yaml`)
- **Boundary**: starts from slice 1 (prefixed API + runnable image); ends with a
  deployable Hosting config, lazy route chunks, and a bundle-size gate. No deploy
  was executed (project ID and credentials deliberately absent).
- **Review budget**: ~490 changed lines including config, script, tests, and runbook.

### Completed Tasks

#### Phase 3: Hosting config

- [x] 3.1 `firebase.json`: public `delta-gim-front-end/dist`; `/api/**` run rewrite (region `southamerica-east1`, service `delta-gim-api`) before `**`→`/index.html`; `/assets/**` immutable then `**` no-cache.
- [x] 3.2 `.firebaserc`: `REPLACE_WITH_FIREBASE_PROJECT_ID` only; binding documented via `firebase use --add`.
- [x] 3.3 `scripts/deploy.sh`: Artifact Registry build/push; `gcloud run deploy` with `--min-instances 0 --max-instances 3 --set-secrets`; frontend build with the client ID; `firebase deploy --only hosting --project "$FIREBASE_PROJECT_ID"`.
- [x] 3.4 `.gitignore`: added `.firebase/` and `firebase-debug.log*`.
- [x] 3.5 Validated `firebase.json` JSON plus rewrite/header order and run target; no deploy executed.

#### Phase 4: Frontend delivery

- [x] 4.1 `src/app/router.tsx`: lazy `LoginPage`, `HealthPage`, `MemberLayout`, `StaffLayout` inside a `<DeferredRoute>` Suspense boundary with `<AuthLoading/>`; guards remain eager.
- [x] 4.2 `vite.config.ts`: Vite 8 Rolldown `build.rolldownOptions.output.codeSplitting.groups` (react 30, mui 20, gis/query 10); no `manualChunks`.
- [x] 4.3 `scripts/check-bundle-size.mjs`: fails on any raw JS chunk above 500 kB, prints every chunk.
- [x] 4.4 `delta-gim-front-end/package.json`: `build` runs `check:bundle-size` after `vite build`.
- [x] 4.5 `tests/lazy-routes.test.tsx`: pending-lazy `role="status"` fallback, `findBy*` login/health/member loads, no redirect while auth bootstraps.
- [x] 4.6 `.env.example`: same-origin `/api` default; `VITE_GOOGLE_CLIENT_ID` documented as required at build.
- [x] 4.7 `LoginPage.tsx`: missing client ID renders an explicit configuration error; `providers.tsx` documents that the empty ID is handled at the login page.

#### Phase 5: Runbook

- [x] 5.1 `docs/deployment.md`: Atlas allowlist posture, Secret Manager keys, budget alerts, deploy order, rollback.
- [x] 5.2 Verified: both workspace test suites, typecheck, lint, build, and the 500 kB gate.

## Files Changed (Slice 2)

| File | Action | What Was Done |
|------|--------|---------------|
| `firebase.json` | Created | SPA fallback, `/api/**` run rewrite, immutable assets, no-cache documents. |
| `.firebaserc` | Created | Non-resolving placeholder project binding. |
| `scripts/deploy.sh` | Created | Build/push image, Cloud Run deploy (`max-instances 3`), frontend build, Hosting deploy. |
| `.gitignore` | Modified | Added `.firebase/` and `firebase-debug.log*`. |
| `delta-gim-front-end/src/app/router.tsx` | Modified | Route-level `React.lazy` + Suspense boundary; guards stay eager. |
| `delta-gim-front-end/vite.config.ts` | Modified | Rolldown `codeSplitting.groups` vendor chunks; `manualChunks` avoided. |
| `delta-gim-front-end/scripts/check-bundle-size.mjs` | Created | Raw JS chunk budget gate (500 kB). |
| `delta-gim-front-end/package.json` | Modified | `check:bundle-size` wired after the build. |
| `delta-gim-front-end/tests/lazy-routes.test.tsx` | Created | Fallback, async route loading, and no-redirect-during-bootstrap coverage. |
| `delta-gim-front-end/.env.example` | Modified | Same-origin API default; build-time client ID requirement. |
| `delta-gim-front-end/src/features/auth/pages/LoginPage.tsx` | Modified | Explicit configuration error when the client ID is missing. |
| `delta-gim-front-end/src/app/providers.tsx` | Modified | Documents the empty-ID handoff to the login page. |
| `eslint.config.js` | Modified | Node globals and `no-console` off for `scripts/**` build tooling. |
| `docs/deployment.md` | Created | Deployment, secret, Atlas, budget, and rollback runbook. |

## Verification Evidence (Slice 2)

| Check | Command | Result |
|-------|---------|--------|
| Frontend tests | `npm test -w delta-gim-front-end` | 10 files / 47 tests passed |
| Backend regression | `npm test -w delta-gim-backend` | 11 files / 93 tests passed |
| Typecheck (both) | `npm run typecheck` | Clean |
| Lint (both) | `npm run lint` | Clean |
| Full build (both) | `npm run build` | Backend tsc + frontend build + size check succeeded |
| Chunk budget | `node scripts/check-bundle-size.mjs` | Largest chunks: `vendor-react` 311.56 kB, `vendor-mui` 203.34 kB, `vendor-gis-query` 33.56 kB; all ≤ 500 kB |
| Route chunks | `vite build` output | `LoginPage` 1.26 kB, `HealthPage` 0.90 kB, `MemberLayout` 0.47 kB, `StaffLayout` 0.46 kB emitted separately |
| Config validation | JSON parse + contract assertions on `firebase.json` | Rewrite order `/api/**` → `**`; header order `/assets/**` → `**`; run region/service correct |
| Script syntax | `bash -n scripts/deploy.sh` | Clean |
| Format | `npx prettier --check` on changed code/docs | Clean |

## Deviations from Design

- `providers.tsx` keeps passing the (possibly empty) client ID to `GoogleOAuthProvider`
  instead of adding a second error surface; `LoginPage` owns the configuration error,
  matching the spec wording ("when the login page loads").
- `eslint.config.js` gained a Node-globals override for `scripts/**` because the
  repository's flat config treated the new `.mjs` build script as browser code.
- Lazy boundaries wrap `MemberLayout`/`StaffLayout`; the shared `UserMenu` is emitted
  as its own small chunk by Rolldown, which is consistent with the design intent.

## Issues Found

None. The Firebase CLI is installed but no project/credentials were used; deployment
remains gated on the operator supplying them.

## Status

12/12 slice-1 tasks + 14/14 slice-2 tasks complete (26/26 overall). Ready for
sdd-verify of the chained change.
