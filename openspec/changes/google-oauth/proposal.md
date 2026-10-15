# Proposal: Google OAuth End-to-End

## Intent

`base-scaffolding` left auth as extension points: `req.context` trusts `x-tenant-id`, `requireRole` passes through, and no user model exists, so tenant isolation fails. This change adds real Google login and enforces tenant + RBAC.

## Scope

### In Scope
- Backend `/auth`: `POST /auth/google`, `GET /auth/me`, `POST /auth/refresh`, `POST /auth/logout`.
- GIS `id_token` verification (`google-auth-library`); access JWT + rotating refresh token (`jose`).
- `httpOnly; Secure; SameSite=Lax` cookies + CSRF; `cors({ credentials: true })`.
- Context from the verified token only; `requireRole` enforcement; `super_admin`.
- `User`/`Invitation`/`RefreshToken` models + indexes; env `super_admin`; invite-first + pending fallback.
- Env keys with zod fail-fast; root `engines.node >=22`.
- Frontend real `AuthProvider`, login/logout, guards, `api-client` credentials + refresh-on-401.

### Out of Scope
- Feature endpoints; invite/staff UI, `super_admin` console, tenant CRUD/`Tenant` model, notifications, extra IdPs.

## Capabilities

### New Capabilities
- `google-authentication`: `id_token` verification, session issue/rotation/refresh/logout, CSRF.
- `access-control`: token-derived tenant/actor/role, RBAC enforcement, `super_admin`.
- `user-provisioning`: models, invite-first + pending fallback, env bootstrap.

### Modified Capabilities
- `backend-runtime`: enforce declared tenant/RBAC/auth contracts; env keys; CORS credentials.
- `frontend-shell`: real auth provider, login/logout, guards, credential-aware api-client.

## Approach

GIS button → `id_token` → `POST /auth/google` → `verifyIdToken` (stubbed in tests) → provision by `Invitation` match, else `pending` → issue cookies → middleware fills `req.context` from the token. Frontend boots from `/auth/me`, refreshes on 401, redirects by role.

## Affected Areas

| Area | Impact |
|------|--------|
| `delta-gim-backend/src/{auth,modules/auth,models,middleware,config}` + `app.ts` | New/Mod |
| `delta-gim-backend/{.env.example,package.json}` | Mod |
| `delta-gim-front-end/src/{features/auth,lib,components/auth,app}` | Mod |
| `delta-gim-front-end/{.env.example,package.json}` | Mod |
| root `package.json` | Mod |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| CSRF/cookie/CORS mismatch (dev vs prod) | High | One cookie config; test both origins |
| Tenant trust regression | Med | Context from token only; test `x-tenant-id` ignored |
| Client ID unavailable | High | Stub `verifyIdToken`; never call Google in CI |
| Review budget (>400 lines) | High | Force-chained stacked slices |
| Secret leakage | Low | `.env` only; extend logger redaction |

## Rollback Plan

Revert the branch: restore the `request-context`/`require-role` seam, drop `/auth` routes, delete the three models, revert `env.ts`/`app.ts`/`engines`. No production data.

## Dependencies

- Google OAuth Client ID (Web) authorized for `http://localhost:5173` (blocks real login only).
- `google-auth-library@^11.3.1` (Node ≥22), `jose`, `cookie-parser`; `@react-oauth/google`.

## Success Criteria

- [ ] Valid `id_token` → httpOnly session; invalid/absent → 401.
- [ ] Role-gated route rejects wrong roles and ignores `x-tenant-id`.
- [ ] Invited email inherits tenant + role; unknown → `pending`; env email → `super_admin`.
- [ ] Refresh rotates, logout revokes, CSRF blocks missing-token mutations.
- [ ] Frontend login/logout/guards end-to-end; tests and build pass.
