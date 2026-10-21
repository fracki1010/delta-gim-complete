# Archive Report: class-booking

**Change**: class-booking
**Archived to**: `openspec/changes/archive/2026-10-21-class-booking/`
**Archive date**: 2026-10-21
**Artifact store mode**: openspec
**Verification verdict**: PASS WITH WARNINGS (no CRITICAL issues remaining)
**SDD cycle**: Complete — proposal → spec → design → tasks → apply → verify → archive.

## Capability Name Reconciliation

The proposal used working aliases that do not match the authoritative capability
names written during the spec phase. The SPEC names are authoritative; the
proposal aliases were treated as historical labels only.

| Proposal alias | Authoritative capability | Domain created/updated |
|---|---|---|
| `class-catalog` | `activity-catalog` | `openspec/specs/activity-catalog/spec.md` (created) |
| `class-scheduling` | `session-scheduling` | `openspec/specs/session-scheduling/spec.md` (created) |
| `class-booking` | `booking-and-waitlist` | `openspec/specs/booking-and-waitlist/spec.md` (created) |
| `backend-runtime` (modified) | `backend-runtime` | `openspec/specs/backend-runtime/spec.md` (updated) |

**No alias domains were created.** There is no `class-catalog`, `class-scheduling`,
or `class-booking` directory under `openspec/specs/`. The change folder name
`class-booking` is retained only as the historical change identifier. The design
artifact already carried this reconciliation note ("Reconciliation for Archive"),
so the archive follows it rather than inventing additional capabilities.

## Task Completion Gate

- Archived `tasks.md`: 24 checkboxes total — 21 implementation tasks (1.1–1.6,
  2.1–2.7, 3.1–3.8) all checked `[x]`.
- 3 open-question checkboxes: 4.1 checked; 4.2 and 4.3 remain unchecked.
- 4.2 (`coachId: null` dedupe) and 4.3 (cancelled-roster visibility) are **decision
  ratification items, not implementation tasks** — classified as such by
  `verify-report.md` ("ratification items, not implementation") and carried as
  non-blocking SUGGESTIONs. No stale implementation checkbox exists, so no
  reconciliation was performed and none was needed.
- The unratified defaults are recorded in this report under "Design Defaults Still
  to Ratify" rather than silently checked off.
- No CRITICAL issues remain in the verify report: the original single CRITICAL
  (untested in-flight booking vs. session-cancellation race) was remediated by
  `921cd7a` and re-verified with a passing, disable-and-restore-proven test.

## Specs Synced

| Domain | Action | Details |
|---|---|---|
| `activity-catalog` | Created | 6 added requirements, 11 scenarios. No main spec existed; the delta was promoted to a full spec. |
| `session-scheduling` | Created | 6 added requirements, 14 scenarios. No main spec existed; the delta was promoted to a full spec. |
| `booking-and-waitlist` | Created | 8 added requirements, 19 scenarios. No main spec existed; the delta was promoted to a full spec. |
| `backend-runtime` | Updated | 2 added requirements (Class Booking Persistence and Indexes, Timezone Library Dependency: 4 scenarios); 2 modified requirements (Feature-Module Express Application, Tenant/Role/Auth-Ready Contracts) replaced in place with 2 added scenarios. |

**Merge mechanics**: for the three new domains the `## ADDED Requirements`
wrapper became `## Requirements`, with the spec `## Purpose` section preserved and
all requirements/scenarios copied verbatim. For `backend-runtime` the two
`MODIFIED` requirement blocks replaced their existing counterparts wholesale,
including the unchanged scenarios and the `(Previously: ...)` provenance notes;
the two `ADDED` requirements were appended at the end of the Requirements section.
No requirement in `backend-runtime` was dropped — all eight pre-existing
requirements (Fail-Fast Environment Configuration, Feature-Module Express
Application, Route-Boundary Validation, Centralized Error Handling, MongoDB
Connection Lifecycle, Health Endpoint, Tenant/Role/Auth-Ready Contracts, Node
Runtime Floor) remain present, plus the two additions. No `REMOVED` or `RENAMED`
requirements existed in any delta.

**Requirement/scenario totals after sync**: activity-catalog 6/11,
session-scheduling 6/14, booking-and-waitlist 8/19, backend-runtime 10/28.

## Archive Contents

- `proposal.md` ✅
- `exploration.md` ✅ (optional)
- `specs/activity-catalog/spec.md` ✅
- `specs/session-scheduling/spec.md` ✅
- `specs/booking-and-waitlist/spec.md` ✅
- `specs/backend-runtime/spec.md` ✅ (delta)
- `design.md` ✅
- `tasks.md` ✅ (21/21 implementation tasks complete; 2 ratification items open)
- `apply-progress.md` ✅
- `verify-report.md` ✅ (original FAIL retained as history + 2026-10-21 re-verification)
- `archive-report.md` ✅ (this file)

The active `openspec/changes/` directory now contains only `archive/`.

## Source of Truth Updated

New and updated capability specs:

- `openspec/specs/activity-catalog/spec.md`
- `openspec/specs/session-scheduling/spec.md`
- `openspec/specs/booking-and-waitlist/spec.md`
- `openspec/specs/backend-runtime/spec.md`

## Quality Gate at Archive

`npm run format:check` → **exit 0** (`All matched files use Prettier code style!`),
confirming the formatting remediation from `6d366ac` holds at archive time. The
verify report's re-verification already records typecheck, lint, build, and test
success on `fcc3851` (225 tests: 178 backend + 47 frontend).

## Review Workload Overages (recorded, NOT fixed)

Every slice exceeded the 400-line default review budget and its own tasks
forecast. Measured with `git diff --numstat` excluding `openspec/`, lockfile, and
build output:

| Slice | Measured changed lines | Tasks forecast | vs 400 budget |
|---|---|---|---|
| S1 activities | ~731 | 350–450 | 1.8× |
| S2 sessions + recurrence | ~1,605 | 550–700 | 4.0× |
| S3 bookings + waitlist | ~2,719 (2,623 code-only before the re-verification re-measure) | 700–800 | 6.8× |

Total code-only across slices: ~4,959 changed lines. Delivery remained
force-chained/stacked-to-main, which satisfies the delivery guard, but reviewers
received four to seven times the intended unit per slice. Any future change of
this shape must either split into smaller work units or record an explicit
`size:exception` before apply. No code was reorganized during archive.

## Non-Blocking Coverage Gaps (recorded, NOT fixed)

From `verify-report.md` re-verification; 52/57 scenarios COMPLIANT, 4 PARTIAL,
1 UNTESTED. None blocks archive:

1. **Seat-leak compensation, generic path** — the duplicate-key compensation path
   is proven (`concurrency.test.ts:92-110`); a generic non-duplicate persistence
   failure is not injected. Code releases the seat in both branches.
2. **Waitlist partial-unique index runtime rejection** — declaration asserted
   (`models.test.ts:186`) and the service pre-check proven
   (`waitlist.test.ts:134`); no direct second-`waiting` insert observes E11000.
3. **`/api` no-prefix negative path** — positive `/api/...` paths are proven; the
   structured-404 half is asserted generically only for `/auth/me`.
4. **Activity soft-delete history preservation** — soft delete and idempotency are
   asserted; no test creates a session first and proves it stays readable after
   deactivation.
5. **Credentialed CORS at runtime** — configuration verified statically in
   `app.ts:79-85`; no request asserts `Access-Control-Allow-Origin` +
   `Access-Control-Allow-Credentials`. This is the single remaining UNTESTED
   scenario.

## Documented Deviation

**Per-route auth guards instead of `router.use` (booking + waitlist routers).**
The design specified `router.use(authenticate, requireTenant)`; the implementation
attaches `[authenticate, requireTenant]` per route. Behavior is equivalent and it
preserves the structured `404` for unmapped paths plus `/health` under an empty
API prefix (the `router.use` form intercepted unmapped paths with `401`). The
consequence: these routers will not fail closed automatically for a future route
added without the guard array. The guard helper must stay mandatory in code
review. Recorded as a WARNING, not corrected at archive.

## Design Defaults Still to Ratify (recorded, NOT fixed)

1. **`coachId: null` dedupe rule** (task 4.2) — `null` participates in the unique
   `(tenantId, activityId, coachId, startAt)` tuple, so one coach-less occurrence
   per activity/instant; a duplicate returns `409 SESSION_CONFLICT`.
2. **Cancelled-booking roster visibility** (task 4.3) — `GET /sessions/:id/bookings`
   excludes `cancelled` rows and there is no v1 history parameter.
3. **`409 SESSION_CONFLICT` documentation** — the code was added for duplicate
   occurrence collisions but is not enumerated in the design error catalog.
4. **Non-member waitlist joins** — the route accepts any authenticated actor and a
   promotion test uses a `coach` as a waiter; the design says "any authenticated",
   the spec only says a member MAY join. Needs an explicit product decision.
5. **`super_admin` integration case** — role-gate bypass with `requireTenant` still
   enforced is covered only by the roles unit and generic gates, not an
   integration test.

## Scope Boundary

Booking is **capacity-only**. Pass/credit consumption, entitlement expiry, and
refunds are explicitly out of scope and remain a future change; `EntitlementPort`
is a no-op seam that the booking service accepts but deliberately does not consult.

## Delivery / Git State

The repository has **no git remote**. The chained slices exist only as local
commits on `feat/class-booking-1-activities`, `feat/class-booking-2-sessions`, and
`feat/class-booking-3-bookings` (stacked to `main`, 17 commits). No PR was opened
and nothing was pushed or deployed.

## Traceability

| Artifact | Path |
|---|---|
| Proposal | `openspec/changes/archive/2026-10-21-class-booking/proposal.md` |
| Delta specs | `openspec/changes/archive/2026-10-21-class-booking/specs/**` |
| Design | `openspec/changes/archive/2026-10-21-class-booking/design.md` |
| Tasks | `openspec/changes/archive/2026-10-21-class-booking/tasks.md` |
| Apply progress | `openspec/changes/archive/2026-10-21-class-booking/apply-progress.md` |
| Verify report | `openspec/changes/archive/2026-10-21-class-booking/verify-report.md` |
| Main specs (synced) | `openspec/specs/{activity-catalog,session-scheduling,booking-and-waitlist,backend-runtime}/spec.md` |
