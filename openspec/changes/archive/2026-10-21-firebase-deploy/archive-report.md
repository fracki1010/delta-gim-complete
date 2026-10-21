# Archive Report: firebase-deploy

**Change**: firebase-deploy
**Archived to**: `openspec/changes/archive/2026-10-21-firebase-deploy/`
**Archive date**: 2026-10-21
**Artifact store mode**: openspec
**Verification verdict (as filed)**: FAIL — one CRITICAL cache-header ordering issue
**Post-verify status**: CRITICAL resolved by commit `67b5534`; no unresolved blocking issue at archive time
**SDD cycle**: Complete — proposal → spec → design → tasks → apply → verify → archive.

## Post-Verify CRITICAL Resolution (READ THIS FIRST)

`verify-report.md` records a FAIL verdict caused by a single CRITICAL issue. That verdict describes the tree **before** commit `67b5534`; it is **not** an open defect at archive time.

| Item | Detail |
|------|--------|
| Original defect | `firebase.json` listed `/assets/**` (immutable) before `**` (no-cache). Firebase Hosting applies every matching header rule and the **last** match wins, so `**` overrode hashed assets with `Cache-Control: no-cache`. |
| Fix commit | `67b5534` — `fix(deploy): apply cache headers last-match order so hashed assets stay immutable` |
| Change made | Swapped the two header rules. Catch-all `**` -> `no-cache` is now first; `/assets/**` -> `public, max-age=31536000, immutable` is now last. |
| Evidence at archive | `node` JSON order assertion read `firebase.json`: rules `["**", "/assets/**"]`, `catchAllIndex: 0`, `assetsIndex: 1`, `lastMatchIsAssets: true`, asset value `public, max-age=31536000, immutable`, catch-all value `no-cache`. |
| Requirement outcome | `hosting-routing / Cache Policy` is satisfied: a hashed asset matches both rules and the last match is immutable; `index.html` matches only the catch-all and stays `no-cache`. |
| Live impact | None. No deploy was ever executed, so the inverted order never reached a live site. |

Consequently, the FAIL verdict in `verify-report.md` is a historical snapshot of the pre-fix tree. It MUST NOT be read as an unresolved CRITICAL issue. The `hosting-routing / Cache Policy` "Hashed assets are immutable" scenario is now satisfied statically; runtime confirmation still requires a real deploy (recorded under follow-ups).

## Capability-Name Reconciliation

The proposal used short aliases that do not match the spec domains. The SPEC names are authoritative; archive created only the spec-named capabilities and did **not** create duplicate domains.

| Proposal alias | Authoritative spec domain | Disposition |
|----------------|---------------------------|-------------|
| `hosting-deployment` | `hosting-routing` | New domain `hosting-routing` created. SPA serving, `/api` rewrite, cache policy, and project binding live here. |
| `backend-container` | `deployment-packaging` | New domain `deployment-packaging` created. Image reproducibility, container runtime contract, and build-context exclusion live here. |
| `bundle-delivery` | `frontend-shell` | Not a separate domain. Route splitting and the 500 kB chunk budget were delivered as the ADDED requirement `Route-Level Code Splitting and Chunk Budget` inside `frontend-shell`. |
| (secrets were folded into `hosting-deployment` in the proposal) | `production-config` | New domain `production-config` created for runtime secrets, production strictness, frontend build config, and env-file hygiene. |

No alias-named capability exists under `openspec/specs/`. The design document already declared the spec names authoritative, so this reconciliation follows the design and the delta specs.

## Task Completion Gate

- Archived `tasks.md`: 26/26 implementation tasks checked `[x]` · 0 unchecked (slice 1: 1.1–1.9, 2.1–2.3; slice 2: 3.1–3.5, 4.1–4.7, 5.1–5.2).
- `verify-report.md` reports "Tasks total 26 / complete 26 / incomplete 0", matching the persisted checkboxes.
- No stale-checkbox reconciliation was required.
- The only CRITICAL in the verify report is resolved by `67b5534` and re-evidenced above, so archive was permitted.

## Specs Synced

| Domain | Action | Details |
|--------|--------|---------|
| deployment-packaging | Created | 3 added requirements (Reproducible Multi-Stage Backend Image, Container Runtime Contract, Build Context Exclusion) · 7 scenarios |
| hosting-routing | Created | 4 added requirements (SPA Hosting Root and Fallback, API Rewrite to the Cloud Run Backend, Cache Policy, Deployable Project Binding) · 9 scenarios |
| production-config | Created | 4 added requirements (Runtime Secret Injection, Production Configuration Strictness, Frontend Build Configuration, Environment File Hygiene) · 9 scenarios |
| backend-runtime | Updated | 2 modified (Feature-Module Express Application, Health Endpoint) · 6 preserved (Fail-Fast Environment Configuration, Route-Boundary Validation, Centralized Error Handling, MongoDB Connection Lifecycle, Tenant/Role/Auth-Ready Contracts, Node Runtime Floor) · scenarios 18 → 22 |
| frontend-shell | Updated | 1 modified (Base API Client) · 1 added (Route-Level Code Splitting and Chunk Budget) · 8 preserved (Vite React TypeScript Shell, Material UI Theme Tokens, TanStack Query Provider, Query-Key Factory, Role-Gated Routing Skeleton, Auth State Provision, Google Login Entry, Logout Affordance) · scenarios 19 → 25 |

For the three new domains, the `# Delta for {domain}` heading became `# {domain} Specification` and the `## ADDED Requirements` wrapper became `## Requirements`, following the existing main-spec convention. For the two modified domains, matching requirement blocks were replaced in place and added requirements appended; `(Previously: ...)` delta annotations were dropped from the main specs as historical delta prose only. No other requirement text was changed and no requirement was invented.

## Archive Contents

- `proposal.md` ✅
- `specs/backend-runtime/spec.md` ✅ (delta, MODIFIED)
- `specs/deployment-packaging/spec.md` ✅ (delta, ADDED)
- `specs/frontend-shell/spec.md` ✅ (delta, MODIFIED + ADDED)
- `specs/hosting-routing/spec.md` ✅ (delta, ADDED)
- `specs/production-config/spec.md` ✅ (delta, ADDED)
- `design.md` ✅
- `tasks.md` ✅ (26/26 complete)
- `apply-progress.md` ✅
- `verify-report.md` ✅ (pre-fix FAIL, superseded by `67b5534`)

## Source of Truth Updated

The following main specs now reflect the implemented behavior:

- `openspec/specs/deployment-packaging/spec.md`
- `openspec/specs/hosting-routing/spec.md`
- `openspec/specs/production-config/spec.md`
- `openspec/specs/backend-runtime/spec.md`
- `openspec/specs/frontend-shell/spec.md`

## Formatting

`npm run format:check` → clean at archive time ("All matched files use Prettier code style!"). `openspec/` is in `.prettierignore`, so the spec sync does not affect that check.

## Known Follow-ups (recorded, NOT fixed here)

1. **Deployment remains unexecuted** — blocked on a real Firebase/GCP project ID, the Blaze plan, and credentials. `.firebaserc` intentionally ships `REPLACE_WITH_FIREBASE_PROJECT_ID`; the operator must run `firebase use --add` and complete `firebase login` / `gcloud auth`.
2. **Atlas posture for dynamic Cloud Run egress** — the MVP runbook documents Network Access `0.0.0.0/0` with a least-privilege database user (`readWrite` on `delta_gim` only, TLS enforced). Hardening path: Serverless VPC connector + Cloud NAT static egress IP, then narrow the allowlist to that IP.
3. **`min-instances=0` cold starts** — accepted. First request after idle may take roughly 2–5 s; raise `min-instances` only if measured latency justifies the cost.
4. **Missing tests** — `VITE_API_URL` override precedence (`resolveBaseUrl()` with the variable stubbed), vendor-chunk hash stability across route changes, and a committed `firebase.json` header-order contract test (catch-all first, `/assets/**` last) to pin last-match semantics. The order assertion used during this archive was ad hoc, not committed.
5. **Slice 2 review overage** — ~474 changed lines (458 additions + 16 deletions) against the ~350-line slice target (~31% over), also above the 400-line PR budget. It remains one deliverable work unit; a future change may split it or record an explicit `size:exception`.
6. **No git remote** — all chained commits are local. The change is not represented by GitHub PRs; slice branches remain unmerged/stacked in this repository only.

## Traceability

| Artifact | Path |
|----------|------|
| Proposal | `openspec/changes/archive/2026-10-21-firebase-deploy/proposal.md` |
| Delta specs | `openspec/changes/archive/2026-10-21-firebase-deploy/specs/**` |
| Design | `openspec/changes/archive/2026-10-21-firebase-deploy/design.md` |
| Tasks | `openspec/changes/archive/2026-10-21-firebase-deploy/tasks.md` |
| Apply progress | `openspec/changes/archive/2026-10-21-firebase-deploy/apply-progress.md` |
| Verify report | `openspec/changes/archive/2026-10-21-firebase-deploy/verify-report.md` |
| Post-verify fix | commit `67b5534` (`firebase.json` header order) |
| Main specs (synced) | `openspec/specs/{deployment-packaging,hosting-routing,production-config,backend-runtime,frontend-shell}/spec.md` |

Artifact store mode is `openspec`; no Engram observations were written for this change, so no observation IDs are recorded.

## Risks

- **Hosting behavior is statically verified only** — deep-link fallback, `/api` rewrite proxying, and cache headers have never run on Firebase Hosting. A post-deploy smoke check is mandatory before treating the release as validated.
- **No committed guard for the fixed defect** — without the header-order contract test, the inverted order can regress silently.
- **Coverage gaps** — the `VITE_API_URL` override and vendor-hash stability scenarios have no covering test.
- **Slice 2 size** — ~474 changed lines weakens review focus for a single unit.
- **Infrastructure exposure** — the documented Atlas `0.0.0.0/0` MVP allowlist depends on a least-privilege DB user and secret hygiene until VPC/static NAT hardening lands.
- **Local-only history** — there is no remote; archiving does not imply the commits are published or merged to a shared branch.

## SDD Cycle Complete

The change has been fully planned, implemented, verified, fixed post-verify, and archived. The next change may begin from the synced main specs.
