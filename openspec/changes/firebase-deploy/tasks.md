# Tasks: Firebase Hosting + Cloud Run Deployment

## Review Workload Forecast

Estimated changed lines: ~380 + ~350. Delivery: force-chained, stacked-to-main, PR 1 → PR 2.

```text
Decision needed before apply: No
Chained PRs recommended: Yes
Chain strategy: stacked-to-main
400-line budget risk: Medium
```

### Work Units

| Unit | PR | Boundary |
|------|----|----------|
| 1. `/api` prefix + image build | PR 1 → main | Start: clean `main`. Finish: image runs, prefix tests green. Verify: `npm test`, `docker build`. Rollback: revert commit. |
| 2. Hosting SPA + `/api` rewrite | PR 2 → main after PR 1 | Start: PR 1 merged. Finish: deployable config, chunks <500 kB. Verify: build + size check. Rollback: revert; `firebase hosting:rollback`. |

## Slice 1: API Prefix + Container (PR 1)

### Phase 1: Prefix contract

- [x] 1.1 `delta-gim-backend/src/config/env.ts`: `API_BASE_PATH` (default `/api`, `''` ok, no trailing slash); production rejects `COOKIE_SECURE!==true` and wildcard `CORS_ORIGIN`.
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

## Slice 2: Hosting + Frontend Delivery (PR 2)

### Phase 3: Hosting config

- [ ] 3.1 `firebase.json`: public `delta-gim-front-end/dist`; `/api/**` rewrite before `**`→`index.html`; `/assets/**` immutable then `**` no-cache.
- [ ] 3.2 `.firebaserc`: `REPLACE_WITH_FIREBASE_PROJECT_ID` only.
- [ ] 3.3 `scripts/deploy.sh`: image push; `gcloud run deploy --max-instances 3 --min-instances 0 --set-secrets`; Hosting via `--project "$FIREBASE_PROJECT_ID"`.
- [ ] 3.4 `.gitignore`: add `.firebase/`, `firebase-debug.log*`.
- [ ] 3.5 Validate `firebase.json`; do not deploy (needs ID + credentials).

### Phase 4: Frontend delivery

- [ ] 4.1 `src/app/router.tsx`: lazy `LoginPage`, `HealthPage`, member/staff trees with `<Suspense fallback={<AuthLoading/>}>`; guards eager.
- [ ] 4.2 `vite.config.ts`: Vite 8 Rolldown `build.rolldownOptions.output.codeSplitting.groups`; no `manualChunks`.
- [ ] 4.3 `scripts/check-bundle-size.mjs`: fail on any raw JS chunk >500 kB.
- [ ] 4.4 `delta-gim-front-end/package.json`: size check after build.
- [ ] 4.5 `tests/lazy-routes.test.tsx`: fallback `role="status"`, `findBy*` load, no redirect during auth load.
- [ ] 4.6 `.env.example`: same-origin default; `VITE_GOOGLE_CLIENT_ID` required at build.
- [ ] 4.7 `providers.tsx`/`LoginPage.tsx`: configuration error when `VITE_GOOGLE_CLIENT_ID` is empty.

### Phase 5: Runbook

- [ ] 5.1 `docs/deployment.md`: Atlas allowlist, Secret Manager keys, budget alerts, deploy order, rollback.
- [ ] 5.2 Verify: build, size check, `npm test` (both workspaces).

## Deployment Gate

Deployment is blocked until the user supplies the Firebase project ID and credentials (Blaze, `firebase login`, `gcloud auth`). Deliverable config only; no deploy.
