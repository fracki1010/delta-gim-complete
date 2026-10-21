# Proposal: Firebase Hosting + Cloud Run Deployment

## Intent

Nothing is deployable and login targets a local origin. This ships one same-origin Hosting SPA fronting the Express API on Cloud Run, and removes the 561 kB chunk blocking first load.

## Scope

### In Scope
- `Dockerfile` (multi-stage, Node 22, `$PORT`, `0.0.0.0`, non-root) + `.dockerignore`.
- `firebase.json`: SPA fallback, `/api/**` → Cloud Run, cache headers.
- `.firebaserc` placeholder + `firebase use --add` step.
- Cloud Run: `max-instances=3`, `min-instances=0`, `southamerica-east1`, deploy script.
- Backend `/api` base-path support + production secret contract.
- Lazy routes + Vite `manualChunks`.
- Runbook: Atlas allowlist, budget alert, deploy, rollback.

### Out of Scope
Performing the deploy, custom DNS, CI/CD pipeline, product features.

## Capabilities

### New Capabilities
- `hosting-deployment`: SPA serving, `/api` rewrite, cache policy, secrets, rollback.
- `backend-container`: image build/run contract.
- `bundle-delivery`: route splitting and vendor chunking.

### Modified Capabilities
- `backend-runtime`: API served under a configurable `/api` prefix.
- `frontend-shell`: production base URL is same-origin `/api`; routes load lazily.

## Approach

Cloud Run runs the compiled Express container; Hosting serves the Vite build and proxies `/api/**` to it, so cookies stay first-party. The backend gains a configurable base path (default `/api`, aligned with the dev proxy) so proxied requests reach real routes. Vite splits vendor/MUI chunks and routes become lazy. Secrets live in Secret Manager, never the image.

## Affected Areas

| Area | Impact |
|------|--------|
| `delta-gim-backend/{Dockerfile,.dockerignore}` | New |
| `delta-gim-backend/src/{app.ts,config/env.ts}` | Modified |
| `firebase.json`, `.firebaserc`, `scripts/deploy.sh` | New |
| `delta-gim-front-end/src/app/router.tsx`, `vite.config.ts` | Modified |
| `docs/deployment.md` | New |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| `/api` prefix 404s (forwarded intact) | High | Configurable prefix, integration test |
| Atlas rejects Cloud Run egress | High | Scoped user, allowlist |
| Cold starts | Med | Loading states; raise min if measured |
| Cookie/CORS/origin mismatch | Med | `COOKIE_SECURE=true`, exact origin |
| Lazy routes break router tests | Med | `findBy*` waits, Suspense fallback |

## Delivery

~550–650 lines; two stacked slices — infra, then bundle work.

## Rollback Plan

Revert commits, restoring root-path mounts and the eager router. Platform: `firebase hosting:rollback`, `gcloud run services delete`. No data migration.

## Dependencies

Firebase project ID (placeholder), Blaze billing, `firebase-tools`, `gcloud`, Cloud Run + Artifact Registry APIs, Atlas access, OAuth origin.

## Success Criteria

- [ ] `docker build` succeeds; `GET /health` returns 200 on `$PORT`.
- [ ] Deep link `/login` served via SPA rewrite.
- [ ] `/api/auth/me` through Hosting returns JSON 401, not HTML.
- [ ] No chunk >500 kB; warning gone.
- [ ] Secrets absent from repo/image; instance cap and budget alert verified.
