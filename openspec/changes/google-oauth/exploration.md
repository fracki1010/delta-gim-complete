# Exploration: google-oauth

- **Change**: `google-oauth`
- **Artifact store**: `openspec`
- **Domain coverage**: backend auth flow, session strategy, user provisioning, Google Cloud credentials, library/version selection, data model, frontend integration, scope boundaries
- **Language contract**: English

## Current State

The `base-scaffolding` change (archived `2026-10-15-base-scaffolding`) deliberately shipped the auth system as **extension points only** — contracts declared, nothing enforced. Verified in this session:

**Backend**
- `delta-gim-backend/src/auth/google-token-verifier.ts` — `GoogleTokenVerifier` interface (`verify(idToken): Promise<ActorClaims>`) and `ActorClaims { subject, email, tenantId, role }`. No implementation exists.
- `delta-gim-backend/src/middleware/request-context.ts` — populates `req.context` from the **`x-tenant-id` request header** (untrusted, unenforced). This is the seam that must be replaced by identity derived from a verified token.
- `delta-gim-backend/src/middleware/require-role.ts` — `ROLES = ['member','reception','coach','admin']`, `requireRole(...roles)` returns a **passthrough** handler (`void roles`). No enforcement.
- `delta-gim-backend/src/config/env.ts` — zod fail-fast config; required keys `NODE_ENV`, `PORT`, `MONGODB_URI`, `CORS_ORIGIN`. No auth/cookie/JWT keys.
- `delta-gim-backend/src/app.ts` — middleware order: `requestLogger → cors({ origin: env.CORS_ORIGIN }) → express.json() → requestContext → /health → notFound → errorHandler`. **CORS credentials are OFF** (no `credentials: true`) and there is no cookie parser.
- `delta-gim-backend/src/errors/app-error.ts` — `AppError(status, code, message, details?)`; central `error-handler.ts` maps it to `{ error: { code, message, details? } }`.
- Middleware validates input with zod (`validate.ts` → `req.validated`, 400 `VALIDATION_ERROR`). Express 5 propagates async errors natively.
- `lib/logger.ts` already redacts `authorization` and the Mongo URI.
- **No User/Mongoose models exist at all** (`modules/` contains only `health`). No auth routes.
- Vitest + Supertest + `mongodb-memory-server` are installed; tests live in `delta-gim-backend/tests/{unit,integration}/`.

**Frontend**
- `app/router.tsx` — public group (`/`, `/login`, `/health`) and role-gated groups: `member` (`RequireRole allow=['member']`) and `staff` (`RequireRole allow=['reception','coach','admin']`).
- `features/auth/context.tsx` — `AuthProvider` is **static**: takes an `initialUser` prop, never fetches or mutates. `roles` and `isAuthenticated` derive from that prop.
- `features/auth/pages/LoginPage.tsx` — placeholder ("Google OAuth is a later change").
- `features/auth/api.ts` — stub `getCurrentUser()` calling `GET /auth/me` (no backend route exists).
- `features/auth/types.ts` — `Role = 'member' | 'reception' | 'coach' | 'admin'`; `AuthUser { id, displayName, roles }`. **No `super_admin`, no tenant, no avatar/email.**
- `components/auth/RequireRole.tsx` — reads `roles` from `useAuth()`; redirects to `/` when not allowed. Works as-is once the context is real, but has no "bootstrap pending" state.
- `lib/api-client.ts` — `apiFetch<T>` sends JSON with `Accept`/`Content-Type`; **no `credentials: 'include'`, no CSRF header, no 401 refresh/retry**. Base URL from `VITE_API_URL` or `/api` dev proxy.
- Dev proxy in `vite.config.ts` maps `/api` → `http://localhost:4000`.

**Contract to build on** (`openspec/specs/backend-runtime/spec.md`, requirement *Tenant, Role, and Auth-Ready Contracts*): request context with tenant/actor/role, a role enumeration, and a route-level role-requirement contract — *enforcement left out of scope* for the scaffold. **This change is where enforcement finally lands.**

**Product constraints (ratified, not re-litigated)**: Google OAuth only (no own password); multi-tenant with `tenantId` on tenant-scoped data; roles `member`/`reception`/`coach`/`admin` (+ likely platform `super_admin`); role-gated layouts (member vs staff).

## Affected Areas

| Path | Impact | Why |
|------|--------|-----|
| `delta-gim-backend/src/auth/**` | Rewrite/extend | Replace the interface-only seam with a real verifier + token service |
| `delta-gim-backend/src/modules/auth/**` | New | `auth.routes.ts`, controller, service (Google exchange, session issue), model lookup |
| `delta-gim-backend/src/models/user.ts` (+ `invitation.ts`, `refresh-token.ts`) | New | First Mongoose models in the repo |
| `delta-gim-backend/src/middleware/request-context.ts` | Rewrite | Derive `req.context` from a verified access token, not `x-tenant-id` |
| `delta-gim-backend/src/middleware/require-role.ts` | Modify | Enforce roles (currently passthrough); add `super_admin` |
| `delta-gim-backend/src/middleware/authenticate.ts` (+ `require-auth.ts`) | New | Verify access token → populate context; reject 401 |
| `delta-gim-backend/src/middleware/csrf.ts` | New | CSRF guard for cookie-based session |
| `delta-gim-backend/src/config/env.ts` | Modify | Add Google/JWT/cookie/CSRF keys (fail-fast) |
| `delta-gim-backend/src/app.ts` | Modify | `cookie-parser`, `cors({ credentials: true })`, mount `/auth` router, auth/CSRF middleware |
| `delta-gim-backend/.env.example` | Modify | Document new keys |
| `delta-gim-backend/package.json` | Modify | Add `google-auth-library`, `jose`, `cookie-parser` (+ types) |
| `delta-gim-front-end/src/features/auth/**` | Rewrite/extend | Real context (bootstrap via `/auth/me`), login/logout, types with tenant/avatar |
| `delta-gim-front-end/src/features/auth/pages/LoginPage.tsx` | Rewrite | Google sign-in button |
| `delta-gim-front-end/src/lib/api-client.ts` | Modify | `credentials: 'include'`, CSRF header, 401→refresh→retry |
| `delta-gim-front-end/src/components/auth/RequireRole.tsx` | Modify | Handle bootstrap loading; add `RequireAuth`/guest guard |
| `delta-gim-front-end/src/app/router.tsx` | Modify | Redirect authenticated users; wire login/logout |
| `delta-gim-front-end/src/layouts/{Member,Staff}Layout.tsx` | Modify | Add logout/user affordance |
| `delta-gim-front-end/.env.example` | Modify | `VITE_GOOGLE_CLIENT_ID` |
| `delta-gim-front-end/package.json` | Modify | Add `@react-oauth/google` |
| `openspec/specs/{backend-runtime,frontend-shell}/spec.md` | Delta via this change | Enforce the previously declared contracts |

## Investigation & Approaches

### 1. OAuth flow — GIS `id_token` vs authorization-code redirect

| Approach | Pros | Cons | Complexity |
|----------|------|------|------------|
| **(A) Google Identity Services button → `id_token` → backend verifies** | No client secret anywhere; SPA-native; backend stays stateless for identity; `google-auth-library.verifyIdToken` is one call; no redirect/state machinery; works with httpOnly-cookie session | Only yields **identity** (no Google API access / no Google refresh token — not needed); token must be posted to backend and short-lived; button UX constrained by Google | Low |
| **(B) Server-side OAuth 2.0 authorization-code redirect** | Enables `offline` access + Google refresh tokens; secret stays server-side; strong for classic web | Requires `GOOGLE_CLIENT_SECRET`; redirect URI registration; `state`/PKCE handling; session/redirect UX for an SPA is fiddlier | Medium–High |

**Decision: (A) GIS `id_token` flow.** The app needs *identity only* (who is this user, in which tenant, with which role) — it never calls Google APIs on the user's behalf. (A) removes the client secret entirely and fits the SPA + cookie-session model. (B) is the right choice only when we later need offline Google data access, which is out of scope.

### 2. Session strategy — token model, signing library, storage

**Token model** (own tokens, issued after Google verification):

| Approach | Pros | Cons |
|----------|------|------|
| Access JWT + refresh token | Short access window; revocable sessions; standard SPA pattern | Two tokens + refresh endpoint + rotation logic |
| Single long-lived JWT | Simplest | No revocation; long exposure window; poor fit for multi-tenant roles changing |

**Signing library**:

| Library | Pros | Cons |
|---------|------|------|
| **`jose`** | ESM-native (`"type": "module"` repo), WebCrypto/Node crypto, asym (`RS256`/`ES256`) and sym (`HS256`), actively maintained, zero CJS interop | Newer API surface |
| `jsonwebtoken` | Battle-tested, huge ecosystem | CJS with `@types`; sync/older API; long-term maintenance uncertain |

**Storage**:

| Approach | Pros | Cons |
|----------|------|------|
| **(A) Access + refresh in `httpOnly` `Secure` `SameSite=Lax` cookies** | XSS cannot read tokens; one mechanism; `apiFetch` only adds `credentials:'include'`; logout = clear cookies | Needs CSRF defence (SameSite + Origin check + double-submit token); needs `cors({ credentials:true })`; cross-site dev requires exact origins |
| (B) Access in memory + refresh in `httpOnly` cookie | Smaller access exposure window; refresh still XSS-safe | More moving parts; access lost on reload → refresh-on-boot dance; JS still handles a bearer |
| (C) Both in `localStorage` / `Authorization` header | Trivial to implement | **XSS-exposed**; any injected script steals tokens; discouraged for auth |

**Decision**: **two-tier tokens — short-lived access JWT (~15 min) + rotating refresh token (~7–30 d) — both in `httpOnly; Secure; SameSite=Lax` cookies, signed with `jose` (HS256 for now, asym later if key rotation matters).** CSRF defence = `SameSite=Lax` + strict **`Origin`/`Referer` check** on state-changing requests + a **double-submit CSRF token** (readable cookie + `X-CSRF-Token` header), because `SameSite=Lax` alone does not cover all legacy/cross-site POST cases. Refresh rotates on every use and is stored hashed server-side for revocation; refresh-token-family reuse detection is deferred. Tradeoff stated plainly: cookies need CORS credentials + CSRF care, but they remove the entire class of "token stolen from `localStorage` via XSS" bugs, which is the bigger risk for a browser app.

### 3. User provisioning — how a first Google login gets `tenantId` + role

This is a **real product decision**, not a technical detail. Options:

| Approach | Pros | Cons |
|----------|------|------|
| (a) **Invite-first** — admin pre-creates an `Invitation { email, tenantId, role }`; first Google login matches email → provisions | Explicit control of tenant + role; no stray users; clean audit | Needs an invite surface (UI deferred) — chicken-and-egg for the very first admin |
| (b) **Open signup → pending-approval** — any Google login creates `status:'pending'`, no tenant, blocked from tenant data until approved | Self-serve, no invite needed | Public form to the internet; approval queue UI needed; risk of spam accounts |
| (c) **Auto-provision** default tenant + `member` | Zero friction | Wrong tenant is likely with multiple sedes; role always `member`; no control |
| (d) **Email-domain → tenant mapping** | Good for B2B single-domain tenants | Fragile for public Gmail users (the common case here) |

**Decision (to ratify)**: **invite-first as the primary path, with a pending-approval fallback for unknown emails**, plus a **bootstrap super-admin** so the first user can exist: on boot, an env allowlist (`SUPER_ADMIN_EMAILS`) is matched at login and gets platform `super_admin` + an optional default tenant. Unknown, non-invited emails are created as `status:'pending'` with no `tenantId` and get a "pending approval" response. This resolves the chicken-and-egg without shipping the invite/admin UI (the `Invitation` model + lookup land here; the management UI is a later change). This choice **must be ratified** before `sdd-spec`.

### 4. Google Cloud credentials required

The user must create/configure, in Google Cloud Console → APIs & Services:

1. **Project** — any name (e.g. "delta-gim").
2. **OAuth consent screen** — User type **External** (or Internal if all users are Workspace); app name, support email, developer contact. Scopes: `openid`, `email`, `profile` (non-sensitive → no Google verification review needed). Publish/testing status noted.
3. **OAuth 2.0 Client ID**, application type **Web application**:
   - **Authorized JavaScript origins**: `http://localhost:5173` (dev), production frontend origin (e.g. `https://app.delta-gim.example`).
   - **Authorized redirect URIs**: not required for the GIS `id_token` button, but add `http://localhost:5173` / production only if a redirect-based flow is ever used. (The authorization-code option (B) would require `http://localhost:4000/api/auth/google/callback`.)

**Where each value goes:**

| Value | Destination |
|-------|-------------|
| Client ID (public, ships to browser) | Frontend env `VITE_GOOGLE_CLIENT_ID` **and** backend env `GOOGLE_CLIENT_ID` (the token `audience`) |
| Client secret | **Not needed** for the chosen flow (only for option B → `GOOGLE_CLIENT_SECRET`) |
| Access-token signing secret | Backend env `JWT_ACCESS_SECRET` |
| Refresh-token signing secret | Backend env `JWT_REFRESH_SECRET` |
| TTLs | Backend env `ACCESS_TOKEN_TTL` (e.g. `15m`), `REFRESH_TOKEN_TTL` (e.g. `7d`) |
| Cookie domain/flags | Backend env `COOKIE_DOMAIN` (optional), `COOKIE_SECURE` derived from `NODE_ENV` |
| Bootstrap admins | Backend env `SUPER_ADMIN_EMAILS` (comma-separated) |
| Existing: allowed origin | `CORS_ORIGIN` — now used with `credentials: true` |

**Blocker note**: real end-to-end login cannot be tested until the user supplies a Client ID; automated tests must stub Google verification.

### 5. Libraries + pinned versions (verified against npm registry, 2026-10-15)

| Side | Package | Latest | Recommendation |
|------|---------|--------|----------------|
| Backend | `google-auth-library` | `11.3.1` | `^11.3.1` — but requires **Node ≥22** |
| Backend | `jose` | `6.2.12` | `^6.2.12` (ESM-native) |
| Backend | `cookie-parser` | `1.4.7` | `^1.4.7` + `@types/cookie-parser@^1.4.10` |
| Backend | `jsonwebtoken` (alt) | `9.0.3` | *Not recommended*; if used: `+ @types/jsonwebtoken@^9.0.10` |
| Frontend | `@react-oauth/google` | `0.13.5` | `^0.13.5` (peers `react`/`react-dom` `>=16.8.0` → React 19 OK) |

**Engine caveat (real)**: root `package.json` declares `engines.node >= 20`, but `google-auth-library@11` requires **Node ≥22** (`10.9.1` is the `legacy-18` line supporting Node ≥18). Local runtime is Node `24.11.1`. Two options: **(i)** use `google-auth-library@^11.3.1` and bump root `engines.node` to `>=22`; or **(ii)** pin `google-auth-library@^10.9.1` and keep `>=20`. Recommendation: **(i)** — Node 20 is EOL, local is 24, and bumping the engine is honest. Ratify the engine bump.

### 6. Data model

```
User {
  _id
  googleId   : string  // Google "sub" — stable identity key
  email      : string  // lowercased, normalized
  emailVerified : boolean
  name       : string
  givenName? : string
  familyName?: string
  avatarUrl? : string
  tenantId?  : ObjectId ref Tenant   // null until provisioned/approved
  roles      : Role[]                // [] until provisioned; may hold 'super_admin'
  status     : 'active' | 'pending' | 'disabled'
  lastLoginAt?: Date
  timestamps : createdAt/updatedAt
}
Indexes: { email: 1 } unique · { googleId: 1 } unique sparse · { tenantId: 1 } · { status: 1 }
         · compound { tenantId: 1, roles: 1 }

Invitation {
  _id, email (lowercased), tenantId, role, invitedBy, status: 'pending'|'accepted'|'revoked'|'expired',
  expiresAt, timestamps
}
Indexes: unique compound { tenantId: 1, email: 1 } · { email: 1 } · TTL { expiresAt: 1 }

RefreshToken (session) {
  _id, userId, tenantId, tokenHash (unique), familyId, expiresAt (TTL), revokedAt?, userAgent?, ip?, timestamps
}
Indexes: unique { tokenHash: 1 } · TTL { expiresAt: 1 } · { userId: 1 } · { familyId: 1 }
```

Notes: **`googleId` (`sub`) is the primary link**, `email` is a secondary unique constraint (emails can change). `Tenant` model is referenced but **not created by this change** (deferred with tenant onboarding); `tenantId` is a loose ObjectId until then. Storing refresh tokens hashed + TTL enables logout/revocation without a separate cache.

### 7. Frontend integration

- **`features/auth/api.ts`**: `loginWithGoogle(idToken) → AuthUser` (`POST /auth/google`), `getCurrentUser()` (`GET /auth/me`), `refresh()` (`POST /auth/refresh`), `logout()` (`POST /auth/logout`).
- **`features/auth/types.ts`**: extend `Role` with `'super_admin'`; `AuthUser { id, email, displayName, avatarUrl, roles, tenantId, status }`; `AuthContextValue` gains `isLoading`, `login()`, `logout()`.
- **`context.tsx`**: real provider — `useEffect` bootstrap calls `/auth/me`; on 401 → unauthenticated; expose `login(idToken)` and `logout()`. This replaces the static `initialUser` prop (tests inject a mock via provider props/fetch stub).
- **`LoginPage.tsx`**: `@react-oauth/google` `<GoogleLogin onSuccess={({credential}) => login(credential)} onError=…>`; redirect to role home on success; handle the `pending`/`disabled` case with a clear message.
- **`RequireRole.tsx`**: keep the allow-list logic; add a **bootstrap-loading** branch (render a spinner/skeleton) so a pending `/auth/me` does not cause a flash-redirect. Add a `RequireAuth` (authenticated-or-redirect) and guest guard for `/login`.
- **`api-client.ts`**: add `credentials: 'include'`; attach `X-CSRF-Token` from the readable CSRF cookie on mutating requests; on `401`, attempt one `/auth/refresh` then retry once, else dispatch an "auth expired" event that the context turns into logout + redirect.
- **`router.tsx` / layouts**: index redirect by role (member → `/member`, staff → `/staff`); logout affordance in `MemberLayout`/`StaffLayout`.
- **Env**: `VITE_GOOGLE_CLIENT_ID` documented in `.env.example`.

### 8. Scope boundaries

**In scope (this change)**
- Backend `/auth` module: `POST /auth/google`, `GET /auth/me`, `POST /auth/refresh`, `POST /auth/logout`.
- Google `id_token` verification (`google-auth-library`), own access/refresh token issue + verify (`jose`).
- Auth middleware that populates `req.context` **from the token** (replacing `x-tenant-id` trust); `requireRole` **enforcement**; `authenticate`/`requireAuth`.
- Cookie + CSRF configuration; `cors({ credentials: true })`.
- `User`, `Invitation`, `RefreshToken` models + indexes; bootstrap super-admin from env; invite-first + pending fallback provisioning.
- Env additions (Google, JWT, cookie, CSRF, bootstrap) with zod fail-fast.
- Frontend auth feature, login/logout, guards, `api-client` credentials + refresh-on-401.
- Tests: backend Supertest (Google verification stubbed, `mongodb-memory-server`), frontend Testing Library with mocked Google button.
- Delta specs enforcing the previously declared tenant/RBAC/auth contracts.

**Out of scope (later changes)**
- Staff invite/admin management UI and user CRUD screens.
- Platform `super_admin` console; tenant CRUD/onboarding; the `Tenant` model itself.
- Refresh-token-family reuse detection / advanced session dashboards.
- Account linking, multiple identity providers, profile editing, email notifications.
- All product feature endpoints (bookings, waitlist, passes, availability).
- Own password auth (never — ratified Google-only).

## Recommendation

1. **Flow**: GIS button → `id_token` → backend `verifyIdToken` (no client secret).
2. **Session**: short-lived **access JWT** + **rotating refresh token**, both in `httpOnly; Secure; SameSite=Lax` cookies, signed with **`jose`**; CSRF = SameSite + Origin check + double-submit token; `apiFetch` uses `credentials: 'include'`.
3. **Provisioning**: **invite-first** primary + **pending-approval** fallback + **env bootstrap super-admin**; `super_admin` added to the role enum.
4. **Libraries**: backend `google-auth-library@^11.3.1` (bump root engine to `>=22`), `jose@^6.2.12`, `cookie-parser@^1.4.7` (+types); frontend `@react-oauth/google@^0.13.5`.
5. **Data model**: `User` (unique `email` + sparse-unique `googleId`, `tenantId`, `roles[]`, `status`), `Invitation`, `RefreshToken` (hashed, TTL).
6. **Frontend**: real `AuthProvider` bootstrapped from `/auth/me`; Google `LoginPage`; `RequireRole` + `RequireAuth` guards with loading state; `api-client` credentials + refresh-on-401.
7. **Delivery**: likely **> 400 changed lines** → plan **chained PRs** (backend auth core → provisioning/models → frontend + tests) in `sdd-tasks`.

## Risks

- **Provisioning model is an unresolved product fork** — invite-first vs pending-approval changes the spec; MUST be ratified before `sdd-spec`.
- **`super_admin` role addition** is a contract change (backend `ROLES` + frontend re-declared `Role`); needs explicit ratification and touch both sides.
- **Engine mismatch**: `google-auth-library@11` needs Node ≥22 vs declared `>=20`; resolve by bumping `engines` (recommended) or pinning `^10.9.1`.
- **CSRF / cookie misconfiguration** is the highest-likelihood runtime failure: `SameSite`, `Secure`, `credentials:true` CORS, and the Origin check must all agree across dev proxy (relative `/api`) and prod (cross-origin `VITE_API_URL`).
- **Multi-tenant trust boundary**: this change MUST stop trusting `x-tenant-id`; tenant/actor/role must come only from the verified token, or tenant isolation is defeated.
- **External Google Cloud dependency**: end-to-end login is blocked until the user creates the OAuth client; automated tests must stub verification (never call Google).
- **Secret handling**: access/refresh secrets must live only in `.env` (gitignored) and stay out of logs (extend `logger` redaction).
- **Review budget**: scope likely exceeds 400 lines → chained/stacked PRs required (see `sdd-phase-common` Section E).
- **`Tenant` model absent**: `tenantId` is a loose ObjectId until tenant onboarding lands; acceptable but must be noted in the design.

## Ready for Proposal

**Yes — with ratification points.** Before `sdd-propose`, the user should confirm:

1. **Provisioning model**: invite-first + pending-approval fallback (recommended) vs open auto-provision vs domain mapping.
2. **`super_admin`**: add it to the role enum (recommended) or keep four roles for now.
3. **Session storage / CSRF**: httpOnly cookies + CSRF token (recommended) vs in-memory access + cookie refresh.
4. **Engine bump**: raise root `engines.node` to `>=22` for `google-auth-library@11` (recommended) vs pin `^10.9.1`.
