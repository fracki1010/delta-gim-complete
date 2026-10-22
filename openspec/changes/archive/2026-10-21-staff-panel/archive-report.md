# Archive Report: staff-panel

**Change**: `staff-panel`
**Archived to**: `openspec/changes/archive/2026-10-21-staff-panel/`
**Archive date**: 2026-10-21
**Artifact store mode**: openspec
**Verification verdict**: PASS WITH WARNINGS (no CRITICAL issues remaining)
**SDD cycle**: Complete — proposal → spec → design → tasks → apply → verify → archive.

## Task Completion Gate

- Archived `tasks.md`: 32 implementation tasks (1.1–1.9, 2.1–2.8, 3.1–3.7, 4.1–4.8) — all checked `[x]`.
- No unchecked implementation task exists, so no archive-time checkbox reconciliation was performed.
- Cross-checked against `apply-progress.md` ("32/32 tasks … complete") and `verify-report.md`
  (Completeness: 32 total, 32 complete, 0 incomplete).
- No CRITICAL issue remains in `verify-report.md`; Round 1 CRITICALs were remediated and
  re-verified as PASS WITH WARNINGS.

## Proposal Drift Reconciliation

The proposal and the authoritative specs diverged because the user explicitly overrode the
proposal during the spec phase. The specs are the source of truth; this report records the
reconciliation rather than rewriting history.

| Item | `proposal.md` said | Specs / implementation | Resolution |
|---|---|---|---|
| Weekly schedule | Out of scope | `admin-console` includes Weekly Schedule Management + Recurrence Generation; `frontend-shell` staff route tree includes Schedule | Included per user override; recorded, not reverted |
| Invitations / team | Out of scope | `admin-console` includes Staff Team and Invitations; `frontend-shell` route tree includes Team | Included per user override; recorded, not reverted |
| `GET /users` | Not in proposal scope (proposal named a staff-only directory as new capability `staff-directory`) | `backend-runtime` includes Staff User Directory + User Router Mounting | Included per user override; recorded, not reverted |
| Capability names | New: `staff-panel`, `staff-directory`; Modified: `frontend-shell`, `booking-and-waitlist` | New domains: `staff-shell`, `admin-console`, `coach-console`, `reception-console`; Modified: `frontend-shell`, `backend-runtime`, `access-control`, `booking-and-waitlist` | Spec domain names are authoritative |
| Slices | S1 shell + catalog, S2 backend, S3 coach, S4 reception | S1 shell + catalog, S2a backend, S2b coach/reception, S3 schedule/team | Task slice names are authoritative |

**No alias domains were created.** There is no `openspec/specs/staff-panel/` or
`openspec/specs/staff-directory/`. The change folder name `staff-panel` is retained only as the
historical change identifier.

## Specs Synced

| Domain | Action | Details |
|---|---|---|
| `staff-shell` | Created | 4 added requirements, 12 scenarios. No main spec existed; delta promoted to full spec. |
| `admin-console` | Created | 5 added requirements, 9 scenarios. No main spec existed; delta promoted to full spec. |
| `coach-console` | Created | 4 added requirements, 12 scenarios. No main spec existed; delta promoted to full spec. |
| `reception-console` | Created | 4 added requirements, 13 scenarios. No main spec existed; delta promoted to full spec. |
| `frontend-shell` | Updated | 2 added requirements (Staff Route Tree, Staff Shell Chrome), 7 scenarios appended. |
| `backend-runtime` | Updated | 4 added requirements (Attendance Window Configuration, Staff User Directory, User Router Mounting, Roster Member Enrichment), 12 scenarios appended. |
| `access-control` | Updated | 1 added requirement (Attendance Check-In Window), 5 scenarios appended. |
| `booking-and-waitlist` | Updated | 1 modified requirement (Roster and Attendance) replaced in place; roster enrichment added, attendance window substituted for the post-start rule, 2 scenarios added (2 → 4), `(Previously: ...)` provenance retained. |

**Merge mechanics**:
- New domains: `## ADDED Requirements` became `## Requirements`; `## Purpose` preserved; content copied verbatim.
- Existing domains: `ADDED` requirements appended at the end of the Requirements section; the
  `booking-and-waitlist` `MODIFIED` block replaced its counterpart wholesale, preserving the unchanged
  scenarios in the delta.
- No `REMOVED` or `RENAMED` requirements existed, so no requirement was dropped or renamed.
- All pre-existing requirements were preserved (verified by requirement-heading inventory).

**Requirement/scenario totals after sync**: staff-shell 4/12, admin-console 5/9, coach-console 4/12,
reception-console 4/13, frontend-shell 13/37, backend-runtime 14/40, access-control 5/14,
booking-and-waitlist 8/21.

## Archive Contents

- `proposal.md` ✅
- `exploration.md` ✅ (optional)
- `specs/` ✅ (8 delta specs: access-control, admin-console, backend-runtime, booking-and-waitlist, coach-console, frontend-shell, reception-console, staff-shell)
- `design.md` ✅
- `tasks.md` ✅ (32/32 implementation tasks complete)
- `apply-progress.md` ✅
- `verify-report.md` ✅ (Round 1 FAIL retained as history + 2026-10-21 re-verification)
- `archive-report.md` ✅ (this file)

The active `openspec/changes/` directory now contains only `archive/`.

## Source of Truth Updated

- `openspec/specs/staff-shell/spec.md` (created)
- `openspec/specs/admin-console/spec.md` (created)
- `openspec/specs/coach-console/spec.md` (created)
- `openspec/specs/reception-console/spec.md` (created)
- `openspec/specs/frontend-shell/spec.md` (updated)
- `openspec/specs/backend-runtime/spec.md` (updated)
- `openspec/specs/access-control/spec.md` (updated)
- `openspec/specs/booking-and-waitlist/spec.md` (updated)

## Quality Gate at Archive

- `npm run format:check` → **exit 0** (`All matched files use Prettier code style!`), run at archive
  time after the spec merge. This confirms the Prettier remediation from `baad27f` still holds.
- `verify-report.md` re-verification (2026-10-21) already records: typecheck exit 0, lint exit 0,
  backend 20 files / 199 tests passed, frontend 21 files / 132 tests passed, build exit 0 with the
  bundle-size gate passing (largest chunk `vendor-mui` 320.58 kB).

## Review Workload Overages (recorded, NOT fixed)

Every slice exceeded the 400-line default review budget and its own tasks forecast. Figures are the
measured insertions recorded by the verify report; they include implementation, tests, and (for S2a)
planning/spec docs.

| Slice | Forecast | Measured changed lines | Result |
|---|---|---|---|
| S1 shell + catalog | ~500 | ~1,589 | ⚠️ Over budget |
| S2a directory + enrichment + window | ~420 | ~1,880 | ⚠️ Over budget |
| S2b coach + reception consoles | ~360 | ~1,507 | ⚠️ Over budget |
| S3 schedule + team | ~600 | ~2,001 | ⚠️ Over budget |

Delivery remained chained/stacked-to-main (S1 → S2a → S2b → S3), which satisfies the delivery guard,
but reviewers received roughly 2.5×–4× the intended unit per slice. The work units remain coherent
and independently revertible. Any future change of this shape must split into smaller work units or
record an explicit `size:exception` before apply. No code was reorganized during archive.

## Remaining Coverage Gaps (recorded, NOT fixed)

From the verify re-verification: **65/74 scenarios COMPLIANT · 9/74 PARTIAL · 0/74 UNTESTED**.
None blocks archive. The 9 PARTIAL scenarios each have a passing test covering only part of the
scenario:

1. **admin-console / Invalid form is blocked** — duration branch covered; `color: orange` branch untested.
2. **coach-console / Waitlist order is preserved** — single waitlist entry asserted; no multi-entry order or booked/waiting distinction.
3. **coach-console / Roster request fails** — `403` covered; generic error + retry state untested.
4. **coach-console / Member is redirected** — guard-level `RequireRole` test only; no `/staff/my-sessions` route-level test.
5. **frontend-shell / Guest is sent to login** — guard-level test only; no `/staff` URL test.
6. **reception-console / Tenant isolation** — server-level `GET /users` isolation covered; no desk-level test.
7. **reception-console / Check-in before the window is rejected** — shared `SessionRoster` path covered; no reception-specific test.
8. **reception-console / Waitlist is visible but not checkable** — waitlist renders; absence of attendance actions on waitlist rows not asserted.
9. **staff-shell / Guest cannot reach staff** — guard-level test only; no `/staff` route test.

## Deferred Items (recorded, NOT fixed)

1. **Changing an active user's role** — deferred; there is no `PATCH /users` endpoint or client.
   Role is assigned only at invitation time; active users are read-only in Team. This was an explicit
   design/apply deferral and is not contradicted by a spec requirement.
2. **Default-coach picker in the activity form** — deferred. The `admin-console` Activity Catalog
   Management requirement enumerates `default coach` among the fields, but the form has no
   `defaultCoachId` field; editing omits the field so existing values are preserved server-side and
   backend validation still exists. Recorded as a WARNING-level deviation, not a CRITICAL.

## Design Deviation (recorded, NOT fixed)

- **Schedule `staleTime` is 30 s, design specifies 60 s.** The sessions agenda query retains its
  pre-existing 30 s `staleTime`; catalog (60 s), rosters (15 s), and users (60 s) match the design.
  Low impact, no spec break.

## Suggestions Carried Forward (recorded, NOT fixed)

1. **Client-side inactive/staff filtering.** `DeskPage` drops non-`active` users in the browser and
   `TeamPage` drops pure-member accounts in the browser because `GET /users` has no `status`/role
   filter. Server-side `status` and `roles` filters would enforce the rule once and remove the
   `limit: 50` truncation risk for tenants with more than 50 accounts.
2. **Test-timeout mitigation.** `tests/setup.ts` raises `asyncUtilTimeout` to 5 s and
   `vitest.config.ts` sets `testTimeout: 15_000` for cold lazy route chunks under parallel jsdom
   workers. This is a pragmatic stabilization; Vitest's own recommendation is `pool: 'vmThreads'` or
   `isolate: false`.
3. **Additional scenario coverage.** Cover the `color: orange` validation branch, add a waitlist
   multi-entry order test and a `member: null` assertion for an unresolvable waitlist entry, and add
   an `ATTENDANCE_WINDOW_MINUTES="soon"` `loadEnv` exit case.
4. **Role-explicit schedule predicate.** `coachId = canManage ? null : user.id` is correct today
   because only `coach`/`admin` reach the page; a future non-coach role granted schedule access would
   see its own (empty) agenda. Prefer `roles.includes('coach') && !canManage` when the route grows.

## Delivery / Git State

The repository has **no git remote**. All chained commits exist only locally on
`feat/staff-panel-3-schedule-team` (stacked on `feat/staff-panel-2b-consoles`, `main` base).
No PR was opened, nothing was pushed, and nothing was deployed. Archive-time `git status` shows only
the spec-sync changes produced by this archive phase (4 modified main specs, 4 new spec domains, and
the change-folder move); no implementation file changed during archive.

## Traceability

| Artifact | Path |
|---|---|
| Proposal | `openspec/changes/archive/2026-10-21-staff-panel/proposal.md` |
| Delta specs | `openspec/changes/archive/2026-10-21-staff-panel/specs/**` |
| Design | `openspec/changes/archive/2026-10-21-staff-panel/design.md` |
| Tasks | `openspec/changes/archive/2026-10-21-staff-panel/tasks.md` |
| Apply progress | `openspec/changes/archive/2026-10-21-staff-panel/apply-progress.md` |
| Verify report | `openspec/changes/archive/2026-10-21-staff-panel/verify-report.md` |
| Main specs (synced) | `openspec/specs/{staff-shell,admin-console,coach-console,reception-console,frontend-shell,backend-runtime,access-control,booking-and-waitlist}/spec.md` |
