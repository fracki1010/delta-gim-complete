# Archive Report: base-scaffolding

**Change**: base-scaffolding
**Archived to**: `openspec/changes/archive/2026-10-15-base-scaffolding/`
**Archive date**: 2026-10-15
**Artifact store mode**: openspec
**Verification verdict**: PASS WITH WARNINGS (no CRITICAL issues)
**SDD cycle**: Complete — proposal → spec → design → tasks → apply → verify → archive.

## Task Completion Gate

- Archived `tasks.md`: 24/24 implementation tasks checked `[x]` · 0 unchecked.
- `verify-report.md` reports "Tasks complete 22 / incomplete 0" over the persisted task set; the archived `tasks.md` lists 24 checkboxes (1.1–1.6, 2.1–2.9, 3.1–3.7, 4.1–4.2). The count label differs from the checkbox total, but every persisted implementation task is checked and no task remains unchecked. No stale-checkbox reconciliation was required.
- No CRITICAL issues in the verify report, so archive was permitted.

## Version Prose Reconciliation (per verify WARNING #3)

The verify report flagged drift between the delta `frontend-shell` spec / `design.md` prose and the normative, implemented pins. Reconciled **before** syncing so the main spec carries the correct versions:

| File | Before | After |
|------|--------|-------|
| `specs/frontend-shell/spec.md` (Role-Gated Routing Skeleton) | "React Router v7" | "React Router 8" |
| `design.md` (Technical Approach) | "React Router v7" | "React Router 8" |
| `design.md` (Architecture Decisions, Router row) | "React Router v7" | "React Router 8" |
| `design.md` (Open Questions, MUI major) | open: "proposal says v6/v7 … confirm pin at tasks" | resolved `@mui/material` 9.x, marked `[x]` |
| `design.md` (Open Questions, Router package) | open: "React Router v7 package … (v7 unified)" | resolved unified `react-router` 8.x, marked `[x]` |

Requirements and scenarios are otherwise unchanged. Normative pins remain `react-router` 8.x and `@mui/material` 9.x (from `tasks.md`).

> Note: `proposal.md` still records the proposal-time baseline ("MUI v6/v7", "React Router v7"). It was intentionally left as the historical proposal record; the task scoped reconciliation to the `frontend-shell` spec and `design.md`.

## Specs Synced

| Domain | Action | Details |
|--------|--------|---------|
| workspace-tooling | Created | 6 added requirements (Monorepo Workspace Layout, Root Automation Scripts, Shared TypeScript Configuration, Lint and Format Convention, Test Tooling Availability, Version-Control Hygiene) |
| backend-runtime | Created | 7 added requirements (Fail-Fast Environment Configuration, Feature-Module Express Application, Route-Boundary Validation, Centralized Error Handling, MongoDB Connection Lifecycle, Health Endpoint, Tenant/Role/Auth-Ready Contracts) |
| frontend-shell | Created | 7 added requirements (Vite React TypeScript Shell, Material UI Theme Tokens, TanStack Query Provider, Query-Key Factory, Role-Gated Routing Skeleton, Base API Client) |

No main specs existed under `openspec/specs/` prior to this archive (greenfield; only `.gitkeep`), so each delta was promoted to a full domain spec: the `# Delta for {domain}` heading became `# {domain} Specification` and the `## ADDED Requirements` wrapper became `## Requirements`. All requirements and scenarios were preserved verbatim apart from the version-prose reconciliation above. No MODIFIED/REMOVED/RENAMED requirements existed.

## Archive Contents

- `proposal.md` ✅
- `exploration.md` ✅ (optional)
- `specs/workspace-tooling/spec.md` ✅
- `specs/backend-runtime/spec.md` ✅
- `specs/frontend-shell/spec.md` ✅
- `design.md` ✅
- `tasks.md` ✅ (24/24 complete)
- `apply-progress.md` ✅
- `verify-report.md` ✅

## Source of Truth Updated

The following main specs now reflect the scaffolded behavior:

- `openspec/specs/workspace-tooling/spec.md`
- `openspec/specs/backend-runtime/spec.md`
- `openspec/specs/frontend-shell/spec.md`

## Known Follow-ups (recorded, NOT fixed here)

1. **jsdom 30 vs root `engines.node >=20` mismatch** — `jsdom@30` requires `^22.22.2 || ^24.15.0 || >=26`, but the root `engines.node: ">=20"` floor is narrower. Cosmetic `EBADENGINE` warnings on install; tests pass on Node v24.11.1. Consider pinning a node-20-compatible jsdom major or raising the root engine floor in a later change.
2. **No coverage provider configured** — `verify.coverage_threshold: 0`; no v8/istanbul provider installed, so coverage is not measurable. Acceptable for a scaffold; enable when behavior grows.
3. **`health` module has no service/model layers** — intentional for the scaffold's only module; the `routes → controller → service → model` pattern is not yet fully exercised. Add a service/model seam or a second module in a later change.
4. **Prettier wiring** — the verify report flagged `npm run format:check` failing (exit 1) on 5 files. **Confirmed resolved**: since fixed and committed (`613fa1f style(scaffold): apply prettier formatting to flagged sources`). `npm run format:check` now exits 0 ("All matched files use Prettier code style!"). Prettier is still not wired into `lint` (eslint-config-prettier only disables conflicting rules); the required command set passes.
5. **Backend/frontend feature work remains** — booking, waitlist, passes, staff-panel actions, and real Google OAuth are out of scope for this scaffold and belong to later changes. Multi-tenant/RBAC/OAuth remain extension-point contracts only (declared, not enforced) and are NOT upgraded to implemented features in the synced specs.

## Traceability

| Artifact | Path |
|----------|------|
| Proposal | `openspec/changes/archive/2026-10-15-base-scaffolding/proposal.md` |
| Delta specs | `openspec/changes/archive/2026-10-15-base-scaffolding/specs/**` |
| Design | `openspec/changes/archive/2026-10-15-base-scaffolding/design.md` |
| Tasks | `openspec/changes/archive/2026-10-15-base-scaffolding/tasks.md` |
| Apply progress | `openspec/changes/archive/2026-10-15-base-scaffolding/apply-progress.md` |
| Verify report | `openspec/changes/archive/2026-10-15-base-scaffolding/verify-report.md` |
| Main specs (synced) | `openspec/specs/{workspace-tooling,backend-runtime,frontend-shell}/spec.md` |

Artifact store mode is `openspec`; no Engram observations were written for this change, so no observation IDs are recorded.

## Risks

- **Scope guard intact**: the synced specs deliberately keep multi-tenant/RBAC/OAuth as extension-point contracts; they MUST NOT be read as implemented features.
- **Spec/design TDD**: `apply.tdd` remains `false`; tests are additive regression, not RED-GREEN-REFACTOR.
- **Proposal historical drift**: `proposal.md` retains proposal-time version prose (MUI v6/v7, React Router v7); the authoritative versions live in `tasks.md` and the reconciled `design.md`/`frontend-shell` spec.
- **No remote**: the apply-progress records that no git remote was configured; all slice commits are local only (no PRs created). This does not affect the spec archive.

## SDD Cycle Complete

The change has been fully planned, implemented, verified, and archived. Next change may begin from the synced main specs.
