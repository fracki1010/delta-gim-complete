# Design: Google OAuth End-to-End

## Technical Approach

GIS `id_token` → `verifyIdToken` (audience `GOOGLE_CLIENT_ID`) → provision/match `User` → HS256 access JWT (15m) and rotating refresh (7d) in `httpOnly` cookies. Identity comes only from signed tokens; `x-tenant-id` is gone.

## Architecture Decisions

- **Flow**: GIS `id_token`, no secret — identity only.
- **Session**: `httpOnly` cookies — XSS-safe, revocable.
- **Signature**: `jose` HS256 (secrets ≥32 chars) — ESM-native.
- **Refresh**: rotate + hash + reuse detection — theft detection.
- **Verifier**: `buildApp({verifier})` — no Google in tests.

## Login Flow

`GoogleLogin → credential → POST /auth/google → verifyIdToken → googleId lookup → allowlist/invite/pending → Set-Cookie → {user} → redirect by role`. Invalid token → `401`; pending/disabled → `403`, no cookies.

## Tokens

Access: `iss=delta-gim`, `aud=delta-gim-api`, `sub`, `email`, `name`, `avatarUrl`, `tenantId`, `role`, `roles`, `status`, `typ=access`, `jti`, `iat`, `exp`; `role` = highest of `super_admin>admin>coach>reception>member`. Refresh: same `iss`/`aud`/`sub`/`tenantId` + `typ=refresh`, `jti`, `familyId`. HS256 via `jose`. Login creates `familyId` + `RefreshToken{tokenHash=sha256(raw),userId,tenantId,familyId,expiresAt}`. Refresh verifies then atomically revokes (`findOneAndUpdate({tokenHash,revokedAt:null})`); already-revoked → reuse: revoke the family, clear cookies, `401 REFRESH_REUSED`; missing → `401 REFRESH_INVALID`; success re-reads the active `User`, re-issuing both in the family. Logout revokes/clears, always `204`. Access may be stale ≤15m; refresh re-reads.

## CSRF, Cookies, CORS

`dg_access`/`dg_refresh` are `httpOnly`; `csrf_token` readable. All: `secure=COOKIE_SECURE`, `sameSite=lax`, `path=/`, `domain=COOKIE_DOMAIN||undefined`, maxAge 15m/7d/7d. CSRF = `nonce.hmac` (HMAC-SHA256 `CSRF_SECRET`), echoed in `X-CSRF-Token`. Mutations require `Origin`/`Referer` = `CORS_ORIGIN` and matching token (`timingSafeEqual`), else `403 CSRF_INVALID`; token checks exempt `/auth/google` and `/auth/logout` (Origin applies). Dev: same-origin Vite `/api`, `COOKIE_SECURE=false`. Prod: absolute `VITE_API_URL`, `cors({origin:CORS_ORIGIN,credentials:true,allowedHeaders:['Content-Type','X-CSRF-Token']})`, `COOKIE_SECURE=true`, `credentials:'include'`; Lax requires same-site.

## Data Model

`User`: `googleId` (unique sparse), `email` (unique lowercase), `emailVerified`, `name`, `givenName?`, `familyName?`, `avatarUrl?`, `tenantId?`, `roles[]`, `status active|pending|disabled`, `lastLoginAt?`, timestamps; indexes `email`, `googleId`, `tenantId`, `status`, `{tenantId,roles}`. `Invitation`: `email`, `tenantId`, `role`, `invitedBy?`, `status pending|accepted|revoked|expired`, `expiresAt`; unique `{tenantId,email}`, TTL `expiresAt`. `RefreshToken`: `userId`, `tenantId?`, `tokenHash` unique, `familyId`, `expiresAt`, `revokedAt?`, `revokedReason?`, `userAgent?`; indexes `tokenHash`, `familyId`, `userId`, TTL `expiresAt`. `Tenant` is an unenforced ObjectId ref; raw tokens are never stored.

## Pipeline

`requestLogger → cors → cookieParser → json → requestContext → csrf → /health → /auth → notFound → errorHandler`. `requestContext` sets `{tenantId:null,actorId:null,role:null,roles:[],authenticated:false}` and reads no headers. `authenticate` verifies `dg_access` (`401 AUTH_REQUIRED|AUTH_INVALID|AUTH_EXPIRED`). `requireRole`: 401 unauthenticated, `super_admin` bypass, else `403 FORBIDDEN`. `requireTenant` → `403 TENANT_REQUIRED`; `super_admin` bypasses roles only. Errors use `AppError`.

## Endpoints

`POST /auth/google` (public, CSRF-token exempt): `{credential}` → `200 {user}` + cookies, `401`, `403 ACCOUNT_PENDING|ACCOUNT_DISABLED`. `POST /auth/refresh` (cookie+CSRF): `200 {user}` + rotated cookies, `401`. `POST /auth/logout` (CSRF-token exempt): `204` + cleared cookies. `GET /auth/me` (`authenticate`): `200 {user}` from claims, `401`. Invitations (`authenticate`, `requireRole('admin')`, `requireTenant`): `POST {email,role,expiresInDays?}` → `201 {invitation}`, `409`; `GET` → tenant-scoped `{invitations}`; `DELETE /:id` → `204`, revoked. `AuthUser {id,email,displayName,avatarUrl,roles,tenantId,status}`.

## Provisioning

`googleId` match refreshes profile/`lastLoginAt`; `disabled` → 403; `pending` retries. Allowlisted `SUPER_ADMIN_EMAILS` → active `super_admin` with `SUPER_ADMIN_DEFAULT_TENANT_ID` or null. Else an unexpired pending invitation grants its tenant/role and becomes `accepted`; else create `pending` (no tenant/roles) → 403, no cookies. Unique keys ensure idempotence.

## Environment

`GOOGLE_CLIENT_ID`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CSRF_SECRET`, `ACCESS_TOKEN_TTL=15m`, `REFRESH_TOKEN_TTL=7d`, `COOKIE_SECURE` (false dev/true prod), `COOKIE_DOMAIN?`, `SUPER_ADMIN_EMAILS`, `SUPER_ADMIN_DEFAULT_TENANT_ID?`; frontend `VITE_GOOGLE_CLIENT_ID`. Zod fail-fast; root `engines.node >=22`; extend log redaction.

## Frontend

Add `super_admin`, plus `email`/`avatarUrl`/`tenantId`/`status` to `AuthUser`. `AuthProvider` bootstraps `/auth/me` (401 → guest), exposing `isLoading`, `login`, `logout`; `initialUser` is the test seam. `LoginPage` uses `GoogleLogin` → `login(credential)` → role redirect. Add `RequireAuth`/`RequireGuest`; `RequireRole` handles loading, redirect, and `super_admin`. `api-client` sends `credentials:'include'`, adds `X-CSRF-Token` on mutations, one single-flight refresh + retry on `401`, then `auth:expired`. `UserMenu` logout in both layouts; `GoogleOAuthProvider` wraps the router.

## Libraries

`google-auth-library@^11.3.1`, `jose@^6.2.13`, `cookie-parser@^1.4.7` + `@types/cookie-parser@^1.4.10`, `@react-oauth/google@^0.13.5` (npm-verified 2026-10-21).

## File Changes

Backend: add `src/auth/{roles,google-verifier,tokens,cookies,csrf}.ts`, `src/models/{user,invitation,refresh-token}.ts`, `src/modules/{auth,invitations}/` (routes, controller, service, schemas; auth also `provisioning.service.ts`), `src/middleware/{authenticate,require-tenant,csrf}.ts`; modify `app.ts`, `config/env.ts`, `middleware/{request-context,require-role}.ts`, `auth/google-token-verifier.ts`, `.env.example`, `package.json`, `tests/setup.ts`. Frontend: modify `features/auth/{types,api,context}`, `LoginPage`, `RequireRole`, `lib/api-client.ts`, `app/{providers,router}`, layouts, `vite-env.d.ts`, `.env.example`, `package.json`; add `features/auth/roles.ts`, `components/auth/{RequireAuth,RequireGuest,UserMenu}.tsx`. Root `package.json`.

## PR Chain

Three local branches, each ≤800 lines. (1) `feat/google-oauth-1-session-core` from the scaffold tip: roles, models, env, token/cookie/CSRF services, verifier, unit tests; verify backend tests + typecheck; revert branch. (2) `feat/google-oauth-2-http-auth` from (1): middleware, auth/invitation modules, provisioning, app wiring, Supertest; verify the backend suite; revert branch. (3) `feat/google-oauth-3-frontend-auth` from (2): frontend, guards, api-client, layouts, tests; verify test + build; revert branch. Scaffold is unmerged: stack now, rebase onto `main` after merge. Review via `git diff base...head`.

## Testing

Backend unit: `parseDuration`, claim mapping, cookie options, token hash, CSRF. Integration (Vitest + Supertest + `mongodb-memory-server`): login cookies/no token body, invalid token, invite/expired/allowlist, rotation + reuse, logout idempotence, CSRF missing/bad origin, `x-tenant-id` ignored, RBAC/`super_admin`, `/auth/me`, invitation scoping. Frontend: bootstrap 200/401/loading, guards, pending message, credentials + CSRF, refresh retry, logout. Stub `GoogleTokenVerifier` via `buildApp({verifier})`; no network; additive tests. Assert expiry by query filter, not TTL deletion.

## Rollout

No migration; new collections. Set env, enable credentialed CORS, deploy same-site, create production indexes. Chain rollback: revert.

## Open Questions

- Confirm prod frontend/API are same-site (`SameSite=Lax`).
- `super_admin` cross-tenant access and invite UI are deferred.
