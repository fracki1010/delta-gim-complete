# Tasks: Google OAuth End-to-End

## Review Workload Forecast

Estimated: S1 ~600 · S2 ~650 · S3 ~450 · total ~1,650 (800-line cap per slice).
Delivery: force-chained (auto-chain). Split: PR1 → PR2 → PR3.

Decision needed before apply: No
Chained PRs recommended: Yes
Chain strategy: stacked-to-main
400-line budget risk: High

**Bases**: PR1 ← `feat/scaffold-frontend-shell` · PR2 ← PR1 · PR3 ← PR2. Rebase onto `main` after scaffold merges; local commits only (no remote).

Paths: backend `delta-gim-backend/src/`, frontend `delta-gim-front-end/src/`.

## Slice 1 — `feat/google-oauth-1-session-core`

Start: scaffold tip, no auth modules. Finish: config/model/token/CSRF layer, no routes.
Verify: `npm test -w delta-gim-backend` + typecheck. Rollback: delete branch; nothing consumes it.

- [x] 1.1 Add `google-auth-library@^11.3.1`, `jose@^6.2.13`, `cookie-parser@^1.4.7`, `@types/cookie-parser@^1.4.10`; root `engines.node` → `>=22`.
- [x] 1.2 Extend `config/env.ts` zod schema with auth keys (secrets ≥32); redact secrets in `lib/logger.ts`.
- [x] 1.3 Create `auth/roles.ts` (`member<reception<coach<admin<super_admin`, highest-role helper).
- [x] 1.4 Create `models/user.ts` with unique sparse `googleId`, unique lowercase `email`, `roles[]`, `status`, `{tenantId,roles}` index.
- [x] 1.5 Create `models/invitation.ts` (unique `{tenantId,email}`, TTL) and `models/refresh-token.ts` (unique hash, `familyId`, TTL).
- [x] 1.6 Create `auth/tokens.ts`: HS256 access/refresh claims, `jti`/`familyId`, sha256 hash, `parseDuration`.
- [x] 1.7 Create `auth/cookies.ts` (options factory) and `auth/csrf.ts` (`nonce.hmac`, `timingSafeEqual`).
- [x] 1.8 Implement `auth/google-verifier.ts` (audience `GOOGLE_CLIENT_ID`); keep the `buildApp({verifier})` seam.
- [x] 1.9 Unit tests: claims, role precedence, cookie flags, hash, CSRF, `parseDuration`.

## Slice 2 — `feat/google-oauth-2-http-auth`

Start: slice 1 primitives. Finish: `/auth` + `/invitations` live, RBAC enforced, `x-tenant-id` dead.
Verify: backend suite with `mongodb-memory-server`. Rollback: revert; scaffold seam restored.

- [x] 2.1 `middleware/request-context.ts` → null context, no header reads; add `authenticate.ts` (`401 AUTH_*`) and `require-tenant.ts`.
- [x] 2.2 Enforce `require-role.ts`: 401 unauthenticated, `super_admin` bypass, else `403 FORBIDDEN`.
- [x] 2.3 Add `middleware/csrf.ts`: Origin/Referer allowlist + double-submit; exempt `/auth/google`, `/auth/logout`.
- [x] 2.4 Create `modules/auth/` (routes, controller, service, zod) for `POST /google`, `GET /me`, `POST /refresh`, `POST /logout`.
- [x] 2.5 Add `provisioning.service.ts`: googleId → allowlist → invite → `pending`; `403` pending/disabled.
- [x] 2.6 Rotation: atomic `findOneAndUpdate({tokenHash,revokedAt:null})`; reuse revokes the family → `401 REFRESH_REUSED`.
- [x] 2.7 Create `modules/invitations/` (admin, tenant-scoped, `409` duplicates, `DELETE` revokes).
- [x] 2.8 Wire `app.ts`: `cookieParser`, credentialed CORS, `csrf`, `/auth`, `/invitations`.
- [x] 2.9 Integration: no tokens in body, invalid `401`, invite/expired/allowlist/pending, rotation+reuse, logout `204`, CSRF, ignored `x-tenant-id`, RBAC, `/auth/me`.

## Slice 3 — `feat/google-oauth-3-frontend-auth`

Start: static stub. Finish: live Google login, guards, refresh, logout.
Verify: frontend tests + build. Rollback: revert; static provider back.

- [ ] 3.1 Extend `features/auth/types.ts` (`super_admin`, `email`, `avatarUrl`, `tenantId`, `status`); add `features/auth/roles.ts`.
- [ ] 3.2 Rewrite `features/auth/{api.ts,context.tsx}`: `/auth/me` bootstrap, `isLoading`, `login`, `logout`, `initialUser` seam.
- [ ] 3.3 Update `lib/api-client.ts`: `credentials:'include'`, CSRF header, single-flight refresh+retry on `401`, `auth:expired`.
- [ ] 3.4 Rework `LoginPage.tsx` with `GoogleLogin`, role redirect, pending message.
- [ ] 3.5 Add `components/auth/{RequireAuth,RequireGuest,UserMenu}.tsx`; extend `RequireRole`.
- [ ] 3.6 Wrap router in `GoogleOAuthProvider`; logout in both layouts; update `vite-env.d.ts`, `.env.example`.
- [ ] 3.7 Tests: bootstrap 200/401/loading, guards, pending, CSRF, refresh retry, logout.

## Notes

- **Google login blocked**: no Web Client ID. Stub `GoogleTokenVerifier`; tests never call Google.
- Strict TDD false: tests additive, not gating.
