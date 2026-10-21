# Verification Report

**Change**: firebase-deploy
**Version**: N/A (delta specs, no version field)
**Mode**: Standard (Strict TDD is `false` per `openspec/config.yaml`)

## Completeness

| Metric | Value |
|--------|-------|
| Tasks total | 26 |
| Tasks complete | 26 |
| Tasks incomplete | 0 |

All 12 slice-1 and 14 slice-2 tasks are checked. No unchecked implementation task blocks archive readiness.

## Build & Tests Execution

**Typecheck**: ✅ Passed
```text
npm run typecheck
  delta-gim-backend: tsc -p tsconfig.json --noEmit (clean)
  delta-gim-front-end: tsc -p tsconfig.json --noEmit && tsc -p tsconfig.node.json --noEmit (clean)
```

**Lint**: ✅ Passed
```text
npm run lint -> backend + frontend eslint (clean)
npm run format:check -> "All matched files use Prettier code style!"
```

**Build**: ✅ Passed
```text
npm run build
  backend: tsc -p tsconfig.build.json (clean)
  frontend: typecheck + vite v8.3.4 build + check:bundle-size
  dist/assets raw sizes (vite report):
    vendor-react 311.56 kB | vendor-mui 203.34 kB | vendor-gis-query 33.56 kB
    index 9.80 kB | LoginPage 1.26 kB | HealthPage 0.90 kB
    MemberLayout 0.47 kB | StaffLayout 0.46 kB
  bundle gate: "every chunk is at or under 500 kB" (largest measured 304.27 kB by byte count)
```

**Tests**: ✅ 140 passed / 0 failed / 0 skipped
```text
npm test -w delta-gim-backend   -> Test Files 11 passed | Tests 93 passed
npm test -w delta-gim-front-end -> Test Files 10 passed | Tests 47 passed
Root `npm test` runs both workspaces: 93 + 47 = 140. Real numbers confirmed.
```

**Coverage**: ➖ Not available (no coverage command configured; `coverage_threshold: 0`)

**Container evidence** (independent run, no deploy):
```text
docker build -f delta-gim-backend/Dockerfile -t delta-gim-backend:verify .  -> success
docker run ... id                                                          -> uid=1000(node)
docker run (no PORT)                                                       -> exit code 1, names PORT
PORT=8080 + mongo:7:
  GET /health      -> 200 {"status":"ok","database":"connected"}
  GET /ready       -> 200 {"status":"ready",...}
  GET /api/auth/me -> 401 JSON {"error":{"code":"AUTH_REQUIRED",...}}
  GET /auth/me     -> 404 JSON {"error":{"code":"NOT_FOUND",...}}
docker stop (SIGTERM) -> exited in 164 ms (< 10 s grace)
Image filesystem: no app .ts sources, no .env, no vitest/typescript binaries in /app.
```

**Config / script validation**:
```text
firebase.json: public=delta-gim-front-end/dist; rewrites [/api/**, **]; headers [/assets/**, **]
.firebaserc: default = REPLACE_WITH_FIREBASE_PROJECT_ID (non-resolving placeholder)
bash -n scripts/deploy.sh -> OK
Dockerfile present; Dockerfile.dockerignore present
Tracked env files: only delta-gim-backend/.env.example and delta-gim-front-end/.env.example
No real Firebase project ID or credentials committed.
SameSite=Lax intact (delta-gim-backend/src/auth/cookies.ts; asserted in auth.test.ts and cookies.test.ts).
Dev/prod prefix parity: Vite proxy forwards `/api` unchanged; backend default `API_BASE_PATH=/api`.
```

## Spec Compliance Matrix

| Requirement | Scenario | Test / Evidence | Result |
|-------------|----------|-----------------|--------|
| backend-runtime / Feature-Module Express Application | Application composes routers and middleware | `tests/integration/auth.test.ts`, `api-prefix.test.ts` | ✅ COMPLIANT |
| backend-runtime / Feature-Module Express Application | Credentialed CORS is enabled | static: `cors({ origin, credentials:true })`; no header assertion | ⚠️ PARTIAL |
| backend-runtime / Feature-Module Express Application | Auth routes mounted under default prefix | `api-prefix.test.ts` covers `/api/auth/me` only | ⚠️ PARTIAL |
| backend-runtime / Feature-Module Express Application | Empty prefix serves proxy-stripped routes | `api-prefix.test.ts > with an empty base path` | ✅ COMPLIANT |
| backend-runtime / Feature-Module Express Application | Routes respond only through the configured prefix | `api-prefix.test.ts` (404 unprefixed, no double mount) | ✅ COMPLIANT |
| backend-runtime / Health Endpoint | Health reflects dependency readiness | `tests/integration/health.test.ts` | ✅ COMPLIANT |
| backend-runtime / Health Endpoint | Readiness fails while a dependency is down | `api-prefix.test.ts > readiness when the database is down` | ✅ COMPLIANT |
| backend-runtime / Health Endpoint | Probes are independent of the API prefix | `api-prefix.test.ts > serves /health and /ready at the root` | ✅ COMPLIANT |
| deployment-packaging / Reproducible Multi-Stage Backend Image | Clean checkout builds the image | `docker build` from clean git tree | ✅ COMPLIANT |
| deployment-packaging / Reproducible Multi-Stage Backend Image | No development artifacts in the final image | image filesystem inspection | ✅ COMPLIANT |
| deployment-packaging / Container Runtime Contract | Server binds the injected port | container `PORT=8080` + `/health` 200 | ✅ COMPLIANT |
| deployment-packaging / Container Runtime Contract | Missing port fails fast | container without `PORT` -> exit 1 naming `PORT` | ✅ COMPLIANT |
| deployment-packaging / Container Runtime Contract | Liveness probe reaches the process | `GET /health` 200 in container | ✅ COMPLIANT |
| deployment-packaging / Container Runtime Contract | Platform stop terminates gracefully | `docker stop` in 164 ms | ✅ COMPLIANT |
| deployment-packaging / Build Context Exclusion | Local secrets never enter the build context | `Dockerfile.dockerignore` + no `.env` in image | ✅ COMPLIANT |
| hosting-routing / SPA Hosting Root and Fallback | Deep link served by fallback | static config only; no deploy allowed | ⚠️ PARTIAL |
| hosting-routing / SPA Hosting Root and Fallback | Static asset preferred over fallback | static config only; no deploy allowed | ⚠️ PARTIAL |
| hosting-routing / API Rewrite to the Cloud Run Backend | Proxied request reaches the backend | backend 401 verified directly; Hosting path not deployed | ⚠️ PARTIAL |
| hosting-routing / API Rewrite to the Cloud Run Backend | Unknown API path stays JSON | backend 404 verified directly; Hosting path not deployed | ⚠️ PARTIAL |
| hosting-routing / API Rewrite to the Cloud Run Backend | Prefix is not stripped | `firebase.json` run rewrite forwards intact (static) | ⚠️ PARTIAL |
| hosting-routing / Cache Policy | Hashed assets are immutable | `firebase.json` header order overrides it (see CRITICAL) | ❌ FAILING |
| hosting-routing / Cache Policy | Document revalidates every load | trailing `**` no-cache applies | ✅ COMPLIANT |
| hosting-routing / Deployable Project Binding | Deploy requires explicit binding | placeholder `.firebaserc` + deploy.sh fail-fast | ✅ COMPLIANT |
| hosting-routing / Deployable Project Binding | Binding overrides the placeholder | operator `firebase use --add` + `--project` (static) | ✅ COMPLIANT |
| frontend-shell / Base API Client | Successful request returns parsed data | `tests/api-client.test.ts` | ✅ COMPLIANT |
| frontend-shell / Base API Client | Non-success response becomes an error | `tests/api-client.test.ts`, `api-auth.test.ts` | ✅ COMPLIANT |
| frontend-shell / Base API Client | Production base resolves to same-origin | `resolveBaseUrl()` fallback test + code inspection | ✅ COMPLIANT |
| frontend-shell / Base API Client | Development falls back to the proxied path | `vite.config.ts` + fallback test | ⚠️ PARTIAL |
| frontend-shell / Base API Client | Explicit override for non-default environments | code implements it; no covering test | ❌ UNTESTED |
| frontend-shell / Base API Client | Unauthorized triggers one refresh and retry | `tests/api-auth.test.ts` | ✅ COMPLIANT |
| frontend-shell / Route-Level Code Splitting and Chunk Budget | Initial load fetches only the shell | lazy-routes test + emitted route chunks; no network assertion | ⚠️ PARTIAL |
| frontend-shell / Route-Level Code Splitting and Chunk Budget | Loading a route chunk does not flash a redirect | `tests/lazy-routes.test.tsx > does not redirect while bootstrapping` | ✅ COMPLIANT |
| frontend-shell / Route-Level Code Splitting and Chunk Budget | Build respects the chunk budget | `vite build` + `check-bundle-size.mjs` | ✅ COMPLIANT |
| frontend-shell / Route-Level Code Splitting and Chunk Budget | Vendor chunks stay stable across route changes | no hash-stability test | ❌ UNTESTED |
| production-config / Runtime Secret Injection | Secrets arrive from the environment | env schema + deploy.sh `--set-secrets` (static) | ⚠️ PARTIAL |
| production-config / Runtime Secret Injection | Repository holds placeholders only | `git ls-files` + scan | ✅ COMPLIANT |
| production-config / Production Configuration Strictness | Insecure cookie flag rejected | `tests/unit/env.test.ts` | ✅ COMPLIANT |
| production-config / Production Configuration Strictness | Wildcard origin rejected | `tests/unit/env.test.ts` | ✅ COMPLIANT |
| production-config / Production Configuration Strictness | Same-origin configuration boots | `tests/unit/env.test.ts` productionSource | ✅ COMPLIANT |
| production-config / Frontend Build Configuration | Client ID available at build time | build path supports it; no bundle assertion | ⚠️ PARTIAL |
| production-config / Frontend Build Configuration | Missing client ID surfaces a configuration error | `tests/login-page.test.tsx` | ✅ COMPLIANT |
| production-config / Environment File Hygiene | Local environment files are ignored | `.gitignore` + `git ls-files` | ✅ COMPLIANT |
| production-config / Environment File Hygiene | Example file documents the contract | both `.env.example` files list required keys | ✅ COMPLIANT |

**Compliance summary**: 27/42 scenarios fully compliant, 13 partial (static-only or incomplete coverage), 1 failing, 1 untested.

## Correctness (Static Evidence)

| Requirement | Status | Notes |
|-------------|--------|-------|
| One configurable API mount | ✅ Implemented | `app.ts` mounts the single feature router once; `apiBasePath === '' ? '/' : apiBasePath`. |
| Root probes outside the prefix | ✅ Implemented | `/health` router and `GET /ready` mounted at app root. |
| Production env strictness | ✅ Implemented | `superRefine` rejects `COOKIE_SECURE !== true` and wildcard `CORS_ORIGIN`, naming keys. |
| Container contract | ✅ Implemented | `node dist/server.js`, `$PORT`, `0.0.0.0`, `USER node`, 10 s forced-exit timer. |
| Hosting SPA + API rewrite | ✅ Implemented | `/api/**` run rewrite precedes `**` -> `/index.html`; prefix preserved. |
| Cache policy | ❌ Incorrect | Header rule order is inverted for Firebase's last-match behavior (see CRITICAL). |
| Project binding placeholder | ✅ Implemented | `.firebaserc` uses `REPLACE_WITH_FIREBASE_PROJECT_ID`; script requires `FIREBASE_PROJECT_ID`. |
| Lazy routes + Suspense | ✅ Implemented | `LoginPage`, `HealthPage`, `MemberLayout`, `StaffLayout` lazy; guards eager. |
| Chunk grouping | ✅ Implemented | Rolldown `codeSplitting.groups`; no `manualChunks`. |
| 500 kB gate | ✅ Implemented | `check-bundle-size.mjs` fails on any raw JS chunk > 500 kB; wired after build. |
| SameSite=Lax preserved | ✅ Implemented | `sameSite: 'lax'` in `createCookieOptions`/`clearCookieOptions`; no `none` relaxation. |
| Dev/prod prefix parity | ✅ Implemented | Vite proxy keeps `/api`; backend default `/api`; Hosting forwards intact. |
| Secret hygiene | ✅ Implemented | Only `.env.example` tracked; no secrets/image material found. |

## Coherence (Design)

| Decision | Followed? | Notes |
|----------|-----------|-------|
| One configurable API mount (default `/api`, `''` allowed) | ✅ Yes | Matches design snippets. |
| Container built from repo root, `node:22-slim`, 3 stages, non-root | ✅ Yes | Verified by successful build + runtime probes. |
| Hosting rewrite and cache policy | ⚠️ Partially | Rewrite order correct; cache header order follows the design but the design's "first matching header rule" premise is factually wrong. |
| Vite 8 Rolldown `codeSplitting.groups` | ✅ Yes | Build emits all three vendor chunks. |
| Secrets classification (Secret Manager vs plain env) | ✅ Yes | `deploy.sh` `--set-secrets` matches the four secret keys. |
| `providers.tsx` vs `LoginPage` error surface | ⚠️ Documented deviation | `LoginPage` owns the missing-client-ID error; matches spec wording and apply-progress deviation note. |
| `eslint.config.js` Node-globals override for `scripts/**` | ⚠️ Documented deviation | Necessary for the new `.mjs` tooling; does not affect specs. |

## Issues Found

**CRITICAL**

1. **Cache header order defeats the immutable-assets requirement** — `firebase.json` lists `"/assets/**" -> public, max-age=31536000, immutable` **before** `"**" -> no-cache`. Firebase Hosting applies header rules in order and the **last** matching rule wins for a given key (documented ordering + firebase-tools maintainer confirmation: "for `headers` we go through the full list and end up applying the last match"). Because `**` also matches `/assets/*`, hashed assets would be served with `Cache-Control: no-cache`, violating the `hosting-routing / Cache Policy` MUST ("Hashed build assets MUST be served with a long-lived immutable cache directive") and the "Hashed assets are immutable" scenario. The design's rationale ("Firebase applies the first matching header rule") is the source of the error.
   - Fix direction: place the catch-all `**` no-cache rule **first** and the `/assets/**` immutable rule **last**, or scope the no-cache rule to document paths. No deploy was run, so this has not affected a live site yet.

**WARNING**

1. **Slice 2 exceeds the review budget** — code/docs diff vs slice 1 is **458 additions + 16 deletions = 474 changed lines**, against the ~350-line slice target and the 400-line PR review budget (~+108 lines, ~31% over target). Reported as requested; consider splitting the lazy-route work, bundle gate, and runbook into a third slice or accepting an explicit `size:exception`.
2. **Hosting behavior is not runtime-verified** — no Firebase project/credentials exist by design, so deep-link fallback, rewrite proxying, and cache headers are validated statically/against documentation only. The cache-order defect above demonstrates why a post-deploy smoke check is needed.
3. **Coverage gaps for two spec scenarios** — `frontend-shell` "Explicit override for non-default environments" (`VITE_API_URL` precedence) and "Vendor chunks stay stable across route changes" have no covering test. TDD is off, so these are additive-test gaps, not process violations.

**SUGGESTION**

1. Add an assertion for the credentialed CORS response (`Access-Control-Allow-Origin` + `Access-Control-Allow-Credentials`) to back the "Credentialed CORS is enabled" scenario.
2. Add a `firebase.json` contract test that asserts header rules in the corrected order (catch-all first, `/assets/**` last) so the last-match semantics cannot regress.
3. Add a `resolveBaseUrl()` test with `VITE_API_URL` stubbed to pin the explicit-override behavior.
4. Extend the prefix integration suite to exercise `/api/auth/google`, `/api/auth/refresh`, and `/api/auth/logout` (currently `/api/auth/me` only) for the default-prefix scenario.

## Skipped Checks

None — proposal, specs, design, and tasks were all present, so completeness, correctness, and design coherence were all evaluated. Deployment itself was intentionally not executed (gate: no project ID/credentials).

## Verdict

**FAIL**

One MUST-level `hosting-routing` cache requirement is violated by the header-rule ordering, so the change is not archive-ready until `firebase.json` is corrected and re-verified. Everything else (26/26 tasks, 140/140 tests, typecheck/lint/format/build, container contract, secret hygiene, SameSite=Lax, prefix parity) passes; slice-2 size overage and static-only Hosting checks are warnings.
