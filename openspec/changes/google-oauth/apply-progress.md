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

- Slice 2 — `feat/google-oauth-2-http-auth` (tasks 2.1–2.9): middleware, `/auth` + `/invitations`, provisioning, rotation/reuse, app wiring, Supertest.
- Slice 3 — `feat/google-oauth-3-frontend-auth` (tasks 3.1–3.7): frontend provider, guards, api-client, login/logout, tests.
- Not started. Slice 2 branches from this branch's tip.

## Review Budget

Source + tests ≈ 1,240 changed lines (`package-lock.json` adds ~290 generated lines). This exceeds the 800-line slice estimate because every primitive ships with unit tests. Implementation code alone is ≈690 lines. If reviewer load matters, tests for models/verifier can be reviewed independently within the same slice; the branch is still one deliverable work unit.
