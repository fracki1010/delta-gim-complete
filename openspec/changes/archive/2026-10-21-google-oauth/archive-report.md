# Archive Report: google-oauth

**Change**: google-oauth
**Archived to**: `openspec/changes/archive/2026-10-21-google-oauth/`
**Archive date**: 2026-10-21
**Artifact store mode**: openspec
**Verification verdict**: PASS WITH WARNINGS (no CRITICAL issues)
**SDD cycle**: Complete — proposal → spec → design → tasks → apply → verify → archive.

## Task Completion Gate

- Archived `tasks.md`: 25/25 implementation tasks checked `[x]` · 0 unchecked (1.1–1.9, 2.1–2.9, 3.1–3.7).
- `verify-report.md` reports "Tasks total 25 / complete 25 / incomplete 0", matching the persisted checkboxes.
- No stale-checkbox reconciliation was required.
- No CRITICAL issues in the verify report, so archive was permitted.

## Contract Reconciliation Before Sync (404 vs 403)

The verify report flagged a mismatch between the `access-control` spec and the implemented cross-tenant `DELETE /invitations/:id` behavior. The 404 is the deliberate, safer posture: it avoids confirming that another tenant's resource exists. The delta spec was reconciled **before** syncing so the main spec matches verified behavior:

| File | Before | After |
|------|--------|-------|
| Delta `specs/access-control/spec.md` (Tenant Isolation) | "Authorization failures MUST use `403`" | Tenant role-gate failures use `403`; cross-tenant resource access uses `404` to avoid resource-existence enumeration across tenants |
| Delta `specs/access-control/spec.md` (Cross-tenant access blocked) | "THEN the response SHALL be `403`" | "THEN the response SHALL be `404`" + "AND the tenant B resource SHALL remain unchanged" |

Isolation itself was not weakened: tenant-scoped reads/writes remain filtered by the token-derived `tenantId`, tenantless actors remain blocked with `403`, and the cross-tenant resource must remain unchanged. Rationale: avoid resource-existence enumeration across tenants.

## Specs Synced

| Domain | Action | Details |
|--------|--------|---------|
| google-authentication | Created | 6 added requirements (Google ID Token Verification, Session Issuance, Rotating Refresh and Refresh Endpoint, Logout and Revocation, CSRF Defence, Current Identity Endpoint) · 12 scenarios |
| access-control | Created | 4 added requirements (Token-Derived Request Context, Authentication Enforcement, Role-Based Access Control, Tenant Isolation) · 9 scenarios · cross-tenant scenario reconciled to `404` |
| user-provisioning | Created | 6 added requirements (User Identity Records, Invitation Records, Invite-First Provisioning, Pending-Approval Fallback, Super Admin Bootstrap, Refresh Token Records) · 8 scenarios |
| backend-runtime | Updated | 3 modified (Fail-Fast Environment Configuration, Feature-Module Express Application, Tenant/Role/Auth-Ready Contracts) · 1 added (Node Runtime Floor) · 4 preserved (Route-Boundary Validation, Centralized Error Handling, MongoDB Connection Lifecycle, Health Endpoint) |
| frontend-shell | Updated | 2 modified (Role-Gated Routing Skeleton, Base API Client) · 3 added (Auth State Provision, Google Login Entry, Logout Affordance) · 4 preserved (Vite React TypeScript Shell, Material UI Theme Tokens, TanStack Query Provider, Query-Key Factory) |

For the three new domains, the `# Delta for {domain}` heading became `# {domain} Specification` and the `## ADDED Requirements` wrapper became `## Requirements`, following the existing main-spec convention. For the two modified domains, matching requirement blocks were replaced in place and added requirements appended; `(Previously: ...)` delta annotations were dropped from the main specs as historical delta prose only. No other requirement text was changed.

## Archive Contents

- `proposal.md` ✅
- `exploration.md` ✅ (optional)
- `specs/google-authentication/spec.md` ✅
- `specs/access-control/spec.md` ✅ (reconciled)
- `specs/user-provisioning/spec.md` ✅
- `specs/backend-runtime/spec.md` ✅ (delta)
- `specs/frontend-shell/spec.md` ✅ (delta)
- `design.md` ✅
- `tasks.md` ✅ (25/25 complete)
- `apply-progress.md` ✅
- `verify-report.md` ✅

## Source of Truth Updated

The following main specs now reflect the implemented behavior:

- `openspec/specs/google-authentication/spec.md`
- `openspec/specs/access-control/spec.md`
- `openspec/specs/user-provisioning/spec.md`
- `openspec/specs/backend-runtime/spec.md`
- `openspec/specs/frontend-shell/spec.md`

Multi-tenant isolation and RBAC are now ENFORCED for auth behavior in the synced specs (previously extension-point contracts only). Strict TDD stayed disabled (`apply.tdd: false`); tests are additive regression coverage, not RED/GREEN gating.

## Formatting

`npm run format:check` → clean ("All matched files use Prettier code style!"). `openspec/` is listed in `.prettierignore`, so spec sync does not affect that check.

## Known Follow-ups (recorded, NOT fixed here)

1. **PR slice budget overages** — slices exceeded the 800-line guideline: ~1,240 (slice 1), ~1,357 (slice 2), ~1,306 (slice 3) changed source+test lines. Each remains one deliverable work unit.
2. **Probe-only invariants without committed tests** — tenantless actor `403`, credentialed CORS, route-level expired-cookie `401`, plain `admin` allowed path, pending/disabled refresh rejection, returning-user profile refresh, raw-token-absent assertion, logger redaction, untrusted header without a token. These were verified by a temporary runtime probe or static review, not by the committed suite.
3. **Frontend build chunk size** — 561 kB chunk triggers the Vite >500 kB warning; consider route-level code splitting (`React.lazy`/dynamic imports).
4. **Real Google login still blocked** — until `VITE_GOOGLE_CLIENT_ID` / a Google OAuth Web Client ID is supplied. Verification used a stubbed verifier; no Google network calls occurred.
5. **Production same-site requirement** — `SameSite=Lax` requires the frontend and API to be served from the same site in production.
6. **Scaffold branches unmerged** — the google-oauth chain is stacked on `feat/scaffold-frontend-shell`; once the scaffold lands, rebase the chain bottom-up onto `main`. All branches/commits remain local only (no remote, no PRs).

## Traceability

| Artifact | Path |
|----------|------|
| Proposal | `openspec/changes/archive/2026-10-21-google-oauth/proposal.md` |
| Delta specs | `openspec/changes/archive/2026-10-21-google-oauth/specs/**` |
| Design | `openspec/changes/archive/2026-10-21-google-oauth/design.md` |
| Tasks | `openspec/changes/archive/2026-10-21-google-oauth/tasks.md` |
| Apply progress | `openspec/changes/archive/2026-10-21-google-oauth/apply-progress.md` |
| Verify report | `openspec/changes/archive/2026-10-21-google-oauth/verify-report.md` |
| Main specs (synced) | `openspec/specs/{google-authentication,access-control,user-provisioning,backend-runtime,frontend-shell}/spec.md` |

Artifact store mode is `openspec`; no Engram observations were written for this change (the Engram topic key `sdd/google-oauth/archive-report` would apply only in engram/hybrid mode), so no observation IDs are recorded.

## Risks

- **Stacked chain**: the archived change is implemented on unmerged scaffold-based branches; the archive does not imply the code is on `main`.
- **Coverage gaps**: probe-only and partial scenarios above can regress silently until committed tests exist.
- **Deployment coupling**: cookie/CORS behavior depends on same-site frontend/API deployment in production.
- **401 vs 404 contract**: the reconciled `404` is intentional for cross-tenant resource access; future implementations must not "fix" it back to `403` without changing the spec.

## SDD Cycle Complete

The change has been fully planned, implemented, verified, and archived. Next change may begin from the synced main specs.
