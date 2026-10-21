# Apply Progress: Google OAuth — Slice 1 (Session Core)

## Delivery

- **Change**: `google-oauth`
- **Slice**: PR1 — session core primitives (no routes)
- **Branch**: `feat/google-oauth-1-session-core`
- **Base**: `feat/scaffold-frontend-shell`
- **Chain strategy**: `stacked-to-main` (force-chained); PR2 stacks on this branch
- **Mode**: Standard (Strict TDD disabled — tests additive, not RED/GREEN gating)
- **Remote**: none — commits are local only. No push, no PR opened.

## Commits

| Commit | Message |
|--------|---------|
| `7968c9e` | `chore(backend): add auth dependencies and raise Node floor to 22` |
| `d58693f` | `feat(backend): validate auth environment and redact secrets` |
| `6f1e728` | `feat(backend): add role vocabulary and user session models` |
| `4776bfc` | `feat(backend): add token, cookie, and CSRF primitives` |
| `d19db8b` | `feat(backend): implement Google ID token verifier` |
| `8dd1b8a` | `style(backend): apply prettier formatting to slice 1 sources` |

## Completed Tasks

- [x] 1.1 Added `google-auth-library@^11.3.1`, `jose@^6.2.13`, `cookie-parser@^1.4.7`, `@types/cookie-parser@^1.4.10`; root `engines.node` is `>=22`.
- [x] 1.2 `config/env.ts` validates `GOOGLE_CLIENT_ID`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CSRF_SECRET` (each ≥32), `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL`, `COOKIE_SECURE`, optional `COOKIE_DOMAIN`, `SUPER_ADMIN_EMAILS`, optional `SUPER_ADMIN_DEFAULT_TENANT_ID`. `lib/logger.ts` redacts secrets, cookies, and bearer headers.
- [x] 1.3 `auth/roles.ts` defines the ordered role vocabulary (`member < reception < coach < admin < super_admin`) plus `highestRole` and `isRole`.
- [x] 1.4 `models/user.ts`: unique sparse `googleId`, unique lowercase `email`, `roles[]`, `status`, indexes on `tenantId`, `status`, and `{tenantId, roles}`.
- [x] 1.5 `models/invitation.ts` (unique `{tenantId,email}`, TTL on `expiresAt`) and `models/refresh-token.ts` (unique `tokenHash`, `familyId`, `userId`, TTL).
- [x] 1.6 `auth/tokens.ts`: HS256 access/refresh claims, `jti`, refresh `familyId`, sha256 `hashToken`, `parseDuration`.
- [x] 1.7 `auth/cookies.ts` options factory for `dg_access`/`dg_refresh`/`csrf_token`; `auth/csrf.ts` `nonce.hmac` with `timingSafeEqual`.
- [x] 1.8 `auth/google-verifier.ts` verifies against `GOOGLE_CLIENT_ID` via an injectable `IdTokenVerifierClient`; the `GoogleTokenVerifier` seam remains for `buildApp({ verifier })`.
- [x] 1.9 Unit tests cover claims, role precedence, cookie flags, hashing, CSRF, and `parseDuration`.

## Files Changed

| File | Action | What Was Done |
|------|--------|---------------|
| `package.json` | Modified | Root `engines.node` → `>=22` |
| `delta-gim-backend/package.json` | Modified | Auth runtime + type dependencies |
| `delta-gim-backend/.env.example` | Modified | Documented auth, cookie, and super-admin keys |
| `delta-gim-backend/src/config/env.ts` | Modified | Auth keys, secret length, TTL, boolean, allowlist parsing |
| `delta-gim-backend/src/lib/logger.ts` | Modified | Secret, cookie, and authorization redaction |
| `delta-gim-backend/src/auth/roles.ts` | Created | Role/status vocabulary + helpers |
| `delta-gim-backend/src/auth/tokens.ts` | Created | Token signing/verification, hashing, duration parsing |
| `delta-gim-backend/src/auth/cookies.ts` | Created | Session cookie option factories |
| `delta-gim-backend/src/auth/csrf.ts` | Created | Double-submit token creation/verification |
| `delta-gim-backend/src/auth/google-token-verifier.ts` | Modified | Seam now returns `GoogleIdentity` |
| `delta-gim-backend/src/auth/google-verifier.ts` | Created | Google ID token verification + claim mapping |
| `delta-gim-backend/src/models/user.ts` | Created | User model + indexes |
| `delta-gim-backend/src/models/invitation.ts` | Created | Tenant invitation model + TTL |
| `delta-gim-backend/src/models/refresh-token.ts` | Created | Hashed refresh sessions + TTL |
| `delta-gim-backend/tests/setup.ts` | Modified | Valid auth env for test imports |
| `delta-gim-backend/tests/unit/*.test.ts` | Created/Modified | Env, roles, models, tokens, cookies, CSRF, verifier |

## Verification

| Command | Result |
|---------|--------|
| `npm test -w delta-gim-backend` | 9 files, 60 tests passed |
| `npm run typecheck -w delta-gim-backend` | clean |
| `npm run lint -w delta-gim-backend` | clean |
| `npx prettier --check` on backend sources/tests | clean |

## Deviations from Design

1. **Verifier seam shape**: `google-token-verifier.ts` previously returned `ActorClaims` carrying `tenantId`/`role` — data Google never provides. It now returns `GoogleIdentity` (google subject + profile only); provisioning derives tenant/role in slice 2. No consumer existed, so this is non-breaking.
2. **Role vocabulary duplication**: `middleware/require-role.ts` still declares the scaffold's four roles and pass-through behaviour. `auth/roles.ts` is canonical for slice 1; slice 2 task 2.2 unifies and enforces it.
3. **Status vocabulary placement**: `USER_STATUSES`/`UserStatus` live in `auth/roles.ts` as shared identity vocabulary instead of an extra file outside the task list.
4. **Test commit granularity**: unit tests ship with the primitive they verify (work-unit-commits rule) instead of one `1.9` tests-only commit. Task 1.9 acceptance is fully covered.
5. **`buildApp({ verifier })` not wired**: slice 1 adds no routes or middleware. The interface plus factory keep the injection seam ready for slice 2 task 2.8.
6. **Tenant references**: models use `ObjectId` refs per design (`Tenant` is unenforced and its model is out of scope).

## Remaining

- Slice 2 — complete; see the Slice 2 section below.
- Slice 3 — `feat/google-oauth-3-frontend-auth` (tasks 3.1–3.7): not started; branches from slice 2's tip.

## Review Budget

Source + tests ≈ 1,240 changed lines (`package-lock.json` adds ~290 generated lines). This exceeds the 800-line slice estimate because every primitive ships with unit tests. Implementation code alone is ≈690 lines. If reviewer load matters, tests for models/verifier can be reviewed independently within the same slice; the branch is still one deliverable work unit.

---

# Apply Progress: Google OAuth — Slice 2 (HTTP Auth)

## Delivery

- **Change**: `google-oauth`
- **Slice**: PR2 — HTTP auth (middleware, `/auth`, `/invitations`, provisioning, app wiring, integration tests)
- **Branch**: `feat/google-oauth-2-http-auth`
- **Base**: `feat/google-oauth-1-session-core`
- **Chain strategy**: `stacked-to-main` (force-chained); PR3 stacks on this branch
- **Mode**: Standard (Strict TDD disabled — tests additive)
- **Remote**: none — commits are local only. No push, no PR opened.

## Commits

| Commit | Message |
|--------|---------|
| `1eb4b87` | `feat(backend): derive request identity from verified tokens` |
| `04889e8` | `feat(backend): provision users from verified Google identities` |
| `b952dac` | `feat(backend): add auth session endpoints with rotating refresh` |
| `f56a874` | `feat(backend): add tenant-scoped invitation endpoints` |
| `f57e5cc` | `feat(backend): wire auth and invitation routes into the app` |
| `b9a4c5a` | `test(backend): cover login, rotation, CSRF, and access control` |

## Completed Tasks

- [x] 2.1 `request-context.ts` seeds `{tenantId:null,actorId:null,role:null,roles:[],authenticated:false}` and reads no headers. `authenticate.ts` verifies the `dg_access` cookie and sets context/`req.auth` (`401 AUTH_REQUIRED|AUTH_INVALID|AUTH_EXPIRED`). `require-tenant.ts` returns `403 TENANT_REQUIRED`.
- [x] 2.2 `require-role.ts` uses the canonical role vocabulary: `401` unauthenticated, `super_admin` bypasses any tenant role gate, otherwise required-role intersection or `403 FORBIDDEN`.
- [x] 2.3 `middleware/csrf.ts` enforces an allowed `Origin`/`Referer` on every state-changing request plus `nonce.hmac` double-submit (`csrf_token` cookie === `X-CSRF-Token`, HMAC verified). `/auth/google` and `/auth/logout` skip only the token check.
- [x] 2.4 `modules/auth/` routes/controller/service/zod for `POST /google`, `GET /me`, `POST /refresh`, `POST /logout`. Tokens are cookie-only; bodies carry `{user}`.
- [x] 2.5 `provisioning.service.ts`: `googleId`/email match → profile refresh; disabled `403`; pending retries allowlist/invite; allowlist → active `super_admin` with optional default tenant; valid pending invite → active tenant/role and invite `accepted`; otherwise `pending` (no tenant/roles) → `403 ACCOUNT_PENDING`.
- [x] 2.6 Rotation uses `findOneAndUpdate({tokenHash,revokedAt:null})`; a revoked token presented again revokes the whole `familyId` → `401 REFRESH_REUSED`; missing/unknown → `401 REFRESH_INVALID`. New tokens stay in the same family.
- [x] 2.7 `modules/invitations/`: `POST` (201, `409 INVITATION_EXISTS`), `GET` (tenant-scoped list), `DELETE /:id` (204, `404` when outside the tenant), all behind `authenticate → requireRole('admin') → requireTenant`.
- [x] 2.8 `app.ts` pipeline: `requestLogger → cors(credentials) → cookieParser → json → requestContext → csrf → /health → /auth → /invitations → notFound → errorHandler`; `buildApp({verifier})` defaults to the real `google-auth-library` verifier only outside tests.
- [x] 2.9 Integration suite covers token-free bodies, invalid credential `401`, invite/expired/allowlist/pending/disabled, pending retry, rotation + reuse, logout `204` idempotence, CSRF missing token/bad origin, ignored `x-tenant-id`, RBAC, tenant-scoped listings, and `/auth/me`.

## Files Changed

| File | Action | What Was Done |
|------|--------|---------------|
| `src/middleware/request-context.ts` | Modified | Null context; no header reads |
| `src/middleware/authenticate.ts` | Created | Access-cookie verification → context and `req.auth` |
| `src/middleware/require-role.ts` | Modified | Enforced RBAC with `super_admin` bypass |
| `src/middleware/require-tenant.ts` | Created | `403 TENANT_REQUIRED` for tenantless actors |
| `src/middleware/csrf.ts` | Created | Origin allowlist + double-submit token |
| `src/auth/cookies.ts` | Modified | Added matching clear-cookie options |
| `src/modules/auth/provisioning.service.ts` | Created | Google identity → allowlist/invite/pending |
| `src/modules/auth/auth.schemas.ts` | Created | Login body, `AuthUser`, claim/user mappers |
| `src/modules/auth/auth.service.ts` | Created | Login, rotation/reuse detection, logout |
| `src/modules/auth/auth.controller.ts` | Created | Cookie issuance/clear + JSON responses |
| `src/modules/auth/auth.routes.ts` | Created | `/auth/*` router |
| `src/modules/invitations/invitation.schemas.ts` | Created | Invite body, params, response mapper |
| `src/modules/invitations/invitation.service.ts` | Created | Tenant-scoped create/list/revoke |
| `src/modules/invitations/invitation.controller.ts` | Created | HTTP mapping |
| `src/modules/invitations/invitation.routes.ts` | Created | `/invitations` router with RBAC |
| `src/app.ts` | Modified | Full pipeline + verifier injection |
| `tests/setup.ts` | Modified | Test default tenant for the bootstrap admin |
| `tests/integration/auth.test.ts` | Created | Supertest + mongodb-memory-server suite |

## Verification

| Command | Result |
|---------|--------|
| `npm test -w delta-gim-backend` | 10 files, 78 tests passed |
| `npm run typecheck -w delta-gim-backend` | clean |
| `npm run lint -w delta-gim-backend` | clean |
| `npx prettier --check` on backend sources/tests | clean |

## Security Notes

- Tenant, actor, roles, and status come only from the verified access token; `x-tenant-id` is never read. Tested with a spoofed header.
- `super_admin` satisfies role gates but NOT the tenant boundary (`requireTenant` still applies), per design.
- Tokens never appear in a response body; session cookies are `httpOnly`, `Secure` per `COOKIE_SECURE`, `SameSite=Lax`; `csrf_token` is readable by design.
- Tests inject a stubbed `GoogleTokenVerifier`; no test can reach Google.
- Logout is idempotent and always answers `204` with cleared cookies.

## Deviations from Design

1. **Invitable role set**: tenant admins may grant `member|reception|coach|admin` only. `super_admin` is bootstrap-only and cannot be delegated through `/invitations` (design did not state this; it is a least-privilege decision).
2. **Origin is mandatory** for all state-changing requests, including token-exempt `/auth/google` and `/auth/logout`, as design requires "Origin applies". Non-browser mutations without `Origin`/`Referer` are rejected with `403 CSRF_INVALID`.
3. **`/auth/me` reads verified claims**, not a fresh DB row, matching design ("from claims"). Refresh re-reads the user and re-issues both tokens.
4. **`returnDocument:'after'`** is used instead of the deprecated Mongoose `new:true`.

## Review Budget

`git diff feat/google-oauth-1-session-core...HEAD`: 1,357 insertions / 20 deletions across 18 files. Source ≈ 913 lines, integration tests ≈ 424 lines. The slice exceeds the 800-line guideline because tasks 2.1–2.9 span five middleware pieces, two feature modules, provisioning, rotation, and app wiring. No extra unit-test variants were added; the test suite is one focused integration file. If reviewer load matters, the invitation module (`modules/invitations/`, ~217 lines) can be reviewed independently inside the same work unit.
