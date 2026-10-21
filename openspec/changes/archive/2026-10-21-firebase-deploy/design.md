# Design: Firebase Hosting + Cloud Run Deployment

## Technical Approach

Cloud Run runs the compiled Express app from a multi-stage image; Firebase Hosting serves the Vite SPA and rewrites `/api/**` to that service with the prefix intact. The backend gains one configurable `API_BASE_PATH` mount (default `/api`) instead of duplicating routes. Same-origin traffic keeps `SameSite=Lax` cookies first-party. The frontend resolves its API base to `/api` in production, splits vendor code and route modules, and fails the build if any raw JS chunk exceeds 500 kB.

Capability names: this design uses the **spec** domains `deployment-packaging`, `hosting-routing`, and `production-config`. The proposal aliases `hosting-deployment`, `backend-container`, and `bundle-delivery` are obsolete; archive MUST create the spec-named domains only.

## Architecture Decisions

### Decision: One configurable API mount

**Choice**: `API_BASE_PATH` (default `/api`, `''` allowed) mounts auth/invitations exactly once. Health probes stay at `/health` and `/ready`, outside the prefix. The Vite dev proxy stops stripping `/api`.
**Alternatives rejected**: mounting both `/` and `/api` (duplicate handlers, drift); stripping the prefix in the Hosting rewrite (Hosting run rewrites forward intact, so the backend would need two mounts).
**Rationale**: dev and production exercise the same path; the spec's empty-prefix scenario remains supported for alternate environments.

```ts
// src/config/env.ts
API_BASE_PATH: z
  .string()
  .trim()
  .default('/api')
  .transform((value, ctx) => {
    if (value === '' || value === '/') return '';
    if (!value.startsWith('/') || value.endsWith('/') || /[?#]/.test(value)) {
      ctx.addIssue({ code: 'custom', message: 'must start with / and have no trailing slash' });
      return z.NEVER;
    }
    return value;
  }),
```

```ts
// src/app.ts
const apiBase = options.apiBasePath ?? env.API_BASE_PATH;
const api = Router();
api.use('/auth', createAuthRouter(authController, authenticate));
api.use('/invitations', createInvitationRouter(invitationController, authenticate));
app.use(apiBase === '' ? '/' : apiBase, api); // exactly one mount
app.use('/health', healthRouter);
app.get('/ready', getReady);
```

Production strictness is added to `envSchema` as a `superRefine`: when `NODE_ENV=production`, reject `COOKIE_SECURE !== true` and any `CORS_ORIGIN` containing `*` (path names the key).

### Decision: Container build from the workspace root

**Choice**: Build context is the repo root because there is one root `package-lock.json`; the image copies only root + backend manifests, so npm workspaces resolve the backend without the frontend. `node:22-slim` (glibc) in builder, deps, and runtime stages.

**Alternatives rejected**: context `delta-gim-backend/` (no lockfile, non-reproducible); `node:22-alpine` (musl risk with native/optional deps); full `npm prune` (leaves frontend prod deps, ~143 MB vs ~40 MB).

**Rationale**: `npm ci --omit=dev -w delta-gim-backend` installs 125 backend-only packages (~40 MB) into `/app/node_modules` when the frontend manifest is absent (verified locally).

`delta-gim-backend/Dockerfile`:

```dockerfile
# syntax=docker/dockerfile:1.7
FROM node:22-slim AS builder
WORKDIR /app
COPY package.json package-lock.json ./
COPY delta-gim-backend/package.json delta-gim-backend/package.json
RUN npm ci
COPY tsconfig.base.json ./
COPY delta-gim-backend/tsconfig.json delta-gim-backend/tsconfig.build.json delta-gim-backend/
COPY delta-gim-backend/src delta-gim-backend/src
RUN npm run build --workspace delta-gim-backend

FROM node:22-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY delta-gim-backend/package.json delta-gim-backend/package.json
RUN npm ci --omit=dev --workspace delta-gim-backend

FROM node:22-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --chown=node:node --from=deps /app/node_modules ./node_modules
COPY --chown=node:node --from=builder /app/delta-gim-backend/dist ./dist
COPY --chown=node:node delta-gim-backend/package.json ./package.json
USER node
EXPOSE 8080
CMD ["node", "dist/server.js"]
```

`delta-gim-backend/Dockerfile.dockerignore` (BuildKit uses this name for a non-root-context Dockerfile; a plain `delta-gim-backend/.dockerignore` is **not** read when the context is the root):

```gitignore
.git
.atl
openspec
docs
delta-gim-front-end
**/node_modules
**/dist
**/coverage
**/.env
**/.env.*
**/*.log
delta-gim-backend/tests
**/*.md
.DS_Store
```

`server.ts` becomes `app.listen(env.PORT, '0.0.0.0', ...)` and keeps the existing `SIGTERM` handler, adding a 10 s forced-exit timer so a hung socket cannot block Cloud Run's grace period.

### Decision: Hosting rewrite and cache policy

**Choice**: `/api/**` → run rewrite (region + service ID) before the SPA fallback. Hashed assets are immutable; the first-matching `**` rule makes documents `no-cache`. Firebase applies the first matching header rule, so `/assets/**` precedes `**`.

`firebase.json`:

```json
{
  "hosting": {
    "public": "delta-gim-front-end/dist",
    "ignore": ["firebase.json", "**/.*", "**/node_modules/**"],
    "rewrites": [
      {
        "source": "/api/**",
        "run": { "serviceId": "delta-gim-api", "region": "southamerica-east1" }
      },
      { "source": "**", "destination": "/index.html" }
    ],
    "headers": [
      {
        "source": "/assets/**",
        "headers": [{ "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }]
      },
      {
        "source": "**",
        "headers": [{ "key": "Cache-Control", "value": "no-cache" }]
      }
    ]
  }
}
```

`.firebaserc` ships a non-resolving placeholder. The operator binds with `firebase use --add` (alias `production`) to the **same GCP project** that hosts Cloud Run and must not commit the resolved file; the script path uses `--project "$FIREBASE_PROJECT_ID"` so no ID is hardcoded.

```json
{ "projects": { "default": "REPLACE_WITH_FIREBASE_PROJECT_ID" } }
```

```bash
firebase login
firebase use --add          # alias: production, project: <real-id>
firebase use production
firebase deploy --only hosting
```

### Decision: Vite 8 chunking API

**Choice**: Use `build.rolldownOptions.output.codeSplitting.groups`. Vite 8 runs Rolldown, where `manualChunks` is deprecated and accepts **no object form**; `codeSplitting` is the supported equivalent.
**Rationale**: verified build with three groups yields `vendor-react` 311.56 kB, `vendor-mui` 203.34 kB, `vendor-gis-query` 33.56 kB, app 11.99 kB raw — all under 500 kB (current eager build was one 561.01 kB chunk).

```ts
// vite.config.ts (server.proxy keeps the prefix: remove the old rewrite)
server: {
  proxy: { '/api': { target: backendTarget, changeOrigin: true } },
},
build: {
  rolldownOptions: {
    output: {
      codeSplitting: {
        groups: [
          {
            name: 'vendor-react',
            test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/,
            priority: 30,
          },
          { name: 'vendor-mui', test: /node_modules[\\/](@mui|@emotion)[\\/]/, priority: 20 },
          {
            name: 'vendor-gis-query',
            test: /node_modules[\\/](@tanstack|@react-oauth)[\\/]/,
            priority: 10,
          },
        ],
      },
    },
  },
},
```

Routes use `React.lazy` + `<Suspense fallback={<AuthLoading />}>`; lazy-load `LoginPage`, `HealthPage`, and the member/staff route trees. Guards stay eager so an unauthorized user redirects without fetching a chunk.

### Decision: Secrets classification

**Choice**: Secret Manager for `MONGODB_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CSRF_SECRET`; plain Cloud Run env for `NODE_ENV`, `API_BASE_PATH`, `CORS_ORIGIN`, `GOOGLE_CLIENT_ID` (public), `COOKIE_SECURE`, TTLs, and `SUPER_ADMIN_EMAILS`. `PORT` is injected by Cloud Run and never set.
**Rationale**: the spec's "secret contract" covers keys that must be runtime-injected; public identifiers and policy flags belong in env. `COOKIE_DOMAIN` stays unset so the cookie is host-only on the Hosting origin.

## Data Flow

```text
Browser ──GET /assets/*──→ Firebase Hosting ──→ immutable asset
    │
    ├──GET /login────────→ Hosting ──→ index.html (SPA fallback, no-cache)
    │
    └──/api/**───────────→ Hosting rewrite (prefix preserved)
                               └──→ Cloud Run (Express, API_BASE_PATH=/api)
                                        ├──→ MongoDB Atlas (TLS + allowlist)
                                        └──→ Google ID token verification
```

## File Changes

| File | Action | Description |
|------|--------|-------------|
| `delta-gim-backend/Dockerfile` | Create | Three-stage build, non-root, `$PORT`, `0.0.0.0` |
| `delta-gim-backend/Dockerfile.dockerignore` | Create | Root-context exclusions; keeps lockfile |
| `delta-gim-backend/src/config/env.ts` | Modify | `API_BASE_PATH`, production strictness |
| `delta-gim-backend/src/app.ts` | Modify | Single prefixed mount, `/ready` |
| `delta-gim-backend/src/server.ts` | Modify | Explicit bind address, forced shutdown timer |
| `delta-gim-backend/src/modules/health/*` | Modify | `GET /ready` 200/503 |
| `delta-gim-backend/tests/setup.ts` | Modify | `API_BASE_PATH=''` for legacy suites |
| `delta-gim-backend/tests/integration/api-prefix.test.ts` | Create | Prefix + empty-prefix + probe coverage |
| `delta-gim-backend/.env.example` | Modify | Document `API_BASE_PATH` |
| `delta-gim-front-end/vite.config.ts` | Modify | Keep `/api` in proxy; `codeSplitting` groups |
| `delta-gim-front-end/src/app/router.tsx` | Modify | `lazy` + `Suspense` route elements |
| `delta-gim-front-end/scripts/check-bundle-size.mjs` | Create | Fail build on raw JS > 500 kB |
| `delta-gim-front-end/package.json` | Modify | Run size check after `vite build` |
| `delta-gim-front-end/tests/lazy-routes.test.tsx` | Create | Suspense + `findBy*` route load |
| `delta-gim-front-end/.env.example` | Modify | Same-origin default; build-time client ID |
| `firebase.json` | Create | Rewrites + cache headers |
| `.firebaserc` | Create | Placeholder project binding |
| `scripts/deploy.sh` | Create | Build image, deploy Cloud Run, deploy Hosting |
| `docs/deployment.md` | Create | Env/secrets, Atlas, budget, rollback |
| `.gitignore` | Modify | `.firebase/`, `firebase-debug.log*` |

## Interfaces / Contracts

`GET /health` stays 200 with `status`/`database`; `GET /ready` returns 200 `{status:'ready', database:'connected', timestamp}` when Mongoose `readyState === 1`, otherwise 503 `{status:'not_ready', database}`. Both are root-mounted.

`buildApp` gains `apiBasePath?: string` for tests; it defaults to `env.API_BASE_PATH`. Frontend `resolveBaseUrl()` is unchanged: `VITE_API_URL` wins, otherwise `/api`; production therefore needs no API URL. `vite-env.d.ts` already types both variables.

Deploy command (run from repo root; `$PROJECT_ID`, `$GOOGLE_CLIENT_ID`, `$SUPER_ADMIN_EMAILS` from the operator shell). `gcloud builds submit --tag` cannot target a nested Dockerfile, so the script builds locally and pushes to Artifact Registry (create the repo once with `gcloud artifacts repositories create delta-gim --repository-format=docker --location=southamerica-east1`):

```bash
IMAGE="southamerica-east1-docker.pkg.dev/$PROJECT_ID/delta-gim/api:$(git rev-parse --short HEAD)"
gcloud auth configure-docker southamerica-east1-docker.pkg.dev
docker build -f delta-gim-backend/Dockerfile -t "$IMAGE" .
docker push "$IMAGE"

gcloud run deploy delta-gim-api \
  --project "$PROJECT_ID" --region southamerica-east1 --platform managed \
  --image "$IMAGE" --allow-unauthenticated --port 8080 \
  --memory 512Mi --cpu 1 --concurrency 40 \
  --min-instances 0 --max-instances 3 --timeout 300 --cpu-boost \
  --set-env-vars "NODE_ENV=production,API_BASE_PATH=/api,CORS_ORIGIN=https://$PROJECT_ID.web.app,COOKIE_SECURE=true,GOOGLE_CLIENT_ID=$GOOGLE_CLIENT_ID,ACCESS_TOKEN_TTL=15m,REFRESH_TOKEN_TTL=7d,SUPER_ADMIN_EMAILS=$SUPER_ADMIN_EMAILS" \
  --set-secrets "MONGODB_URI=delta-gim-mongodb-uri:latest,JWT_ACCESS_SECRET=delta-gim-jwt-access:latest,JWT_REFRESH_SECRET=delta-gim-jwt-refresh:latest,CSRF_SECRET=delta-gim-csrf:latest" \
  --startup-probe "httpGet.path=/ready,initialDelaySeconds=5,periodSeconds=10,timeoutSeconds=3,failureThreshold=3" \
  --liveness-probe "httpGet.path=/health,initialDelaySeconds=15,periodSeconds=30,timeoutSeconds=3,failureThreshold=3"
```

## Testing Strategy

| Layer | What to Test | Approach |
|-------|--------------|----------|
| Unit | `API_BASE_PATH` normalization; production rejects `COOKIE_SECURE=false` / wildcard origin | Extend `tests/unit/env.test.ts` with `parseEnv` cases |
| Integration | `/api/auth/me` → 401 JSON; `/auth/me` → structured 404; `/health` + `/ready` at root | New `api-prefix.test.ts`, Supertest with `buildApp({ apiBasePath: '/api' })` and mongodb-memory-server |
| Integration | Empty prefix still serves `/auth/me` | Same file, `buildApp({ apiBasePath: '' })` |
| Component | Lazy route renders after chunk resolves; fallback has `role="status"`; no redirect while auth loading | `tests/lazy-routes.test.tsx`, `findByRole` + mocked health fetch; existing `findBy*` waits |
| Build | No raw JS chunk > 500 kB | `scripts/check-bundle-size.mjs`, wired into `npm run build` |
| Manual | Image runs as non-root, `/health` on `$PORT`, SIGTERM exits within grace | `docker run -e PORT=8080 -p 8080:8080`; docs checklist |

Existing auth suites keep root paths because `tests/setup.ts` sets `API_BASE_PATH=''`; the dedicated prefix suite proves the production default. The 500 kB check is additive, not TDD-gated.

## Migration / Rollout

No data migration. Deploy backend first (Cloud Run), verify `/ready`, then Hosting so the rewrite has a live target. `CORS_ORIGIN` is set to the final Hosting origin before the first Hosting release. Rollback: `firebase hosting:rollback`; `gcloud run services update-traffic delta-gim-api --to-revisions <previous>=100`; or delete the service to stop cost. Revert commits restores root mounts and eager routes. No changes to `SameSite=Lax` or cookie paths.

## Production Runbook (docs/deployment.md)

- **Atlas**: dedicated user `delta_gim_app` with `readWrite` on `delta_gim` only; TLS enforced; MVP Network Access `0.0.0.0/0` because Cloud Run egress is dynamic. Hardening path: Serverless VPC connector + Cloud NAT static IP, then narrow the allowlist to that IP. Rotate the password if a URI is ever exposed.
- **Secrets**: create `delta-gim-mongodb-uri`, `delta-gim-jwt-access`, `delta-gim-jwt-refresh`, `delta-gim-csrf`; grant the runtime service account `roles/secretmanager.secretAccessor`. Never put values in `firebase.json`, the image, or a committed `.env`.
- **Frontend build**: `VITE_GOOGLE_CLIENT_ID=<id> npm run build -w delta-gim-front-end`; leave `VITE_API_URL` unset so the bundle uses same-origin `/api`.
- **Budget**: Billing → Budgets & alerts → project scope, monthly cap, 50/90/100% email alerts; `max-instances=3` is the runtime guard.
- **Rollback**: Hosting release rollback, Cloud Run traffic-to-revision, or service deletion; secret rotation if leakage is suspected.

## Delivery Slices

Two stacked-to-main slices, both under the 400-line review target:

1. **API prefix + container** (~380 lines): `Dockerfile`, `Dockerfile.dockerignore`, env/app/server/health changes, Vite proxy prefix change, backend tests, `.env.example`.
2. **Hosting + frontend delivery** (~350 lines): `firebase.json`, `.firebaserc`, `scripts/deploy.sh`, lazy router, `codeSplitting`, size check, frontend test, `docs/deployment.md`, `.gitignore`.

Slice 2 depends on slice 1 because removing the proxy rewrite without the prefixed backend breaks dev.

## Open Questions

- [ ] Confirm the Firebase project ID and whether `southamerica-east1` is the intended Hosting-adjacent region (design default).
- [ ] Accept `0.0.0.0/0` Atlas access for the MVP, or fund a VPC connector + static NAT from day one?
