# Verification Report

**Change**: `staff-panel`
**Version**: N/A (delta specs: access-control, admin-console, backend-runtime, booking-and-waitlist, coach-console, frontend-shell, reception-console, staff-shell)
**Mode**: Standard (Strict TDD off — tests are additive; no TDD checks run)
**Date**: 2026-10-21 (initial verification) · re-verified 2026-10-21
**Branch**: `feat/staff-panel-3-schedule-team` (stacked, local commits only)
**Artifact store**: openspec
**Current verdict**: **PASS WITH WARNINGS** — all 8 previously blocking scenarios now have passing runtime coverage and the coach schedule is scoped to the coach. See [Re-verification — Fix Round](#re-verification--fix-round-2026-10-21) at the end; the Round 1 evidence below is preserved for history.

References below use `BE/` for `delta-gim-backend/tests/` and `FE/` for `delta-gim-front-end/tests/`.

## Completeness

| Metric | Value |
|--------|-------|
| Tasks total | 32 |
| Tasks complete | 32 |
| Tasks incomplete | 0 |

All tasks in `tasks.md` (1.1–1.9, 2.1–2.8, 3.1–3.7, 4.1–4.8) are checked and map to implemented files. `git status` is clean; no uncommitted work.

## Build & Tests Execution

| Command | Result |
|---------|--------|
| `npm run typecheck` | ✅ exit 0 (both workspaces) |
| `npm run lint` | ✅ exit 0 (both workspaces) |
| `npm test` | ✅ exit 0 (BE 20 files / 199 tests · FE 21 files / 125 tests) |
| `npm test -w delta-gim-backend` | ✅ 20 files / **199 tests** passed |
| `npm test -w delta-gim-front-end` | ✅ 21 files / **125 tests** passed |
| `npm run build` | ✅ exit 0; bundle-size gate passed, every chunk ≤ 500 kB |
| `npm run format:check` | ❌ exit 1 — 8 files need Prettier |

**Typecheck / lint**
```text
npm run typecheck  → backend tsc --noEmit; frontend tsc --noEmit + tsc -p tsconfig.node.json --noEmit
npm run lint       → eslint . (both workspaces), no findings
```

**Tests (real numbers, not estimates)**
```text
npm test -w delta-gim-backend
  Test Files  20 passed (20)
       Tests  199 passed (199)
  Duration  23.59s

npm test -w delta-gim-front-end
  Test Files  21 passed (21)
       Tests  125 passed (125)
  Duration  11.18s

npm test (root)
  backend  20 files / 199 tests passed
  frontend 21 files / 125 tests passed
```

**Build**
```text
npm run build
  backend  tsc -p tsconfig.build.json                                ✅
  frontend tsc + vite v8.3.4 (856 modules) + check:bundle-size       ✅
  Largest chunk: vendor-mui 328.27 kB (320.58 KiB raw) — under 500 kB
  vendor-react 311.58 kB (304.28 KiB raw)
  SchedulePage 12.83 kB, TeamPage 5.08 kB, ActivitiesPage 6.02 kB, DeskPage 4.29 kB
  Bundle size check passed: every chunk is at or under 500 kB.
```

**Format check (failing)**
```text
npm run format:check
[warn] delta-gim-backend/src/modules/users/users.routes.ts
[warn] delta-gim-backend/tests/integration/users.test.ts
[warn] delta-gim-backend/tests/integration/waitlist.test.ts
[warn] delta-gim-backend/tests/unit/env.test.ts
[warn] delta-gim-front-end/src/features/sessions/hooks.ts
[warn] delta-gim-front-end/src/features/staff/pages/SchedulePage.tsx
[warn] delta-gim-front-end/src/features/staff/pages/TeamPage.tsx
[warn] delta-gim-front-end/tests/admin-schedule.test.tsx
```

**Coverage**: ➖ Not available (`openspec/config.yaml` sets `coverage_threshold: 0`; no coverage script).

**Runtime scope note**: Strict TDD is off, so no test-first/TDD compliance checks were run. Runtime evidence is still required for spec-scenario compliance.

## Spec Compliance Matrix

74 scenarios across 8 delta specs. Statuses: ✅ COMPLIANT (covering test passed), ⚠️ PARTIAL (passing test covers only part), ❌ UNTESTED (no covering test / scenario not satisfied).

### access-control (5/5 compliant)

| Scenario | Test | Result |
|---|---|---|
| Check-in inside the window is allowed | `BE/integration/bookings.test.ts > accepts attendance inside the configured window` | ✅ COMPLIANT |
| Boundary is inclusive | `BE/unit/attendance-window.test.ts > opens exactly 30 minutes before the start (inclusive boundary)` | ✅ COMPLIANT |
| Too early is rejected | `BE/integration/bookings.test.ts > rejects attendance before the window opens and leaves the booking booked` | ✅ COMPLIANT |
| Zero window restores the post-start rule | `BE/integration/bookings.test.ts > requires the start when the window is zero` | ✅ COMPLIANT |
| Member cannot mark attendance | `BE/integration/bookings.test.ts > forbids members and rejects unknown statuses` | ✅ COMPLIANT |

### admin-console (8 compliant / 1 partial)

| Scenario | Test | Result |
|---|---|---|
| Admin creates an activity | `FE/staff-activities.test.tsx > creates a valid activity and refreshes the table without reloading` | ✅ COMPLIANT |
| Invalid form is blocked | `FE/staff-activities.test.tsx > blocks submission when duration is below one` | ⚠️ PARTIAL — duration branch covered; `color: orange` branch untested |
| Week grid shows sessions | `FE/admin-schedule.test.tsx > lists the week in start order and hides cancelled sessions by default` | ✅ COMPLIANT |
| Capacity below booked is refused | `FE/admin-schedule.test.tsx > refuses capacity below the booked count and leaves the session unchanged` | ✅ COMPLIANT |
| Weekly grid is generated | `FE/admin-schedule.test.tsx > reports created and skipped occurrences and stays idempotent` + `BE/integration/sessions.test.ts > materializes one generated session per matching weekday` | ✅ COMPLIANT |
| Re-running is idempotent | `FE/admin-schedule.test.tsx > reports created and skipped occurrences and stays idempotent` + `BE/integration/sessions.test.ts > is idempotent: re-running the same rule creates nothing` | ✅ COMPLIANT |
| Admin invites a coach | `FE/admin-team.test.tsx > invites a coach at invite time and shows the pending row` | ✅ COMPLIANT |
| Staff roles are visible | `FE/admin-team.test.tsx > lists invitations and staff users without member accounts` | ✅ COMPLIANT |
| Non-admin is redirected | `FE/staff-shell.test.tsx > redirects a coach away from the admin catalog` | ✅ COMPLIANT |

### backend-runtime (12/12 compliant)

| Scenario | Test | Result |
|---|---|---|
| Reception searches members | `BE/integration/users.test.ts > lets reception search members by name or email within the tenant` | ✅ COMPLIANT |
| Admin lists the current team | `BE/integration/users.test.ts > lets an admin list the current team with roles and status` | ✅ COMPLIANT |
| Member is forbidden | `BE/integration/users.test.ts > forbids members and tenantless actors` | ✅ COMPLIANT |
| Results are tenant-scoped | `BE/integration/users.test.ts > never returns users from another tenant` | ✅ COMPLIANT |
| Secrets are not exposed | `BE/integration/users.test.ts > exposes identity fields only` | ✅ COMPLIANT |
| Window defaults to thirty | `BE/unit/env.test.ts > defaults to 30 when the key is absent` | ✅ COMPLIANT |
| Window is overridable | `BE/unit/env.test.ts > accepts a non-negative override including zero` | ✅ COMPLIANT |
| Invalid window fails fast | `BE/unit/env.test.ts > rejects negative, fractional, and non-numeric values naming the key` + `loadEnv > exits non-zero and names the offending key` | ✅ COMPLIANT |
| Users route uses the configured prefix | `BE/integration/users.test.ts > is mounted under the API prefix and not at the server root` | ✅ COMPLIANT |
| Roster includes member identity | `BE/integration/bookings.test.ts > includes member identity in roster order` | ✅ COMPLIANT |
| Waitlist keeps order and identity | `BE/integration/waitlist.test.ts > includes member identity without changing FIFO order or positions` | ✅ COMPLIANT |
| Unresolvable member is not leaked | `BE/integration/bookings.test.ts > keeps unresolved and foreign-tenant members null` | ✅ COMPLIANT |

### booking-and-waitlist (4/4 compliant)

| Scenario | Test | Result |
|---|---|---|
| Coach marks attendance after the start | `BE/integration/bookings.test.ts > lets a coach mark attendance once the session started` | ✅ COMPLIANT |
| Check-in inside the window is accepted | `BE/integration/bookings.test.ts > accepts attendance inside the configured window` | ✅ COMPLIANT |
| Attendance before the window is rejected | `BE/integration/bookings.test.ts > rejects attendance before the window opens and leaves the booking booked` | ✅ COMPLIANT |
| Zero window requires the start | `BE/integration/bookings.test.ts > requires the start when the window is zero` | ✅ COMPLIANT |

### coach-console (7 compliant / 3 partial / 2 untested)

| Scenario | Test | Result |
|---|---|---|
| Only own sessions are listed | `FE/coach-console.test.tsx > lists only assigned sessions and treats cancelled rows as opt-in` (asserts `coachId=coach-1`) | ✅ COMPLIANT |
| Empty agenda is explicit | (none found) | ❌ UNTESTED — empty message exists (`"No sessions assigned in this range."`), no test renders it |
| Cancelled sessions are opt-in | `FE/coach-console.test.tsx > lists only assigned sessions and treats cancelled rows as opt-in` | ✅ COMPLIANT |
| Roster shows member names | `FE/coach-console.test.tsx > opens the roster with member identity and the FIFO waitlist` | ✅ COMPLIANT |
| Waitlist order is preserved | `FE/coach-console.test.tsx > opens the roster with member identity and the FIFO waitlist` | ⚠️ PARTIAL — single entry `#1`; no multi-entry order or booked/waiting distinction assertion |
| Roster request fails | `FE/coach-console.test.tsx > renders a forbidden state instead of the agenda on a 403` | ⚠️ PARTIAL — 403 covered; generic error + retry state untested |
| Mark a member attended | `FE/coach-console.test.tsx > checks a member in optimistically and confirms the change` | ✅ COMPLIANT |
| Mark a member as no-show | (none found) | ❌ UNTESTED — `no_show` button and API branch exist; no FE or BE test completes a `no_show` transition |
| Too early is rejected | `FE/coach-console.test.tsx > surfaces the window rejection and keeps the booking unchanged` | ✅ COMPLIANT |
| Already marked member cannot transition again | `BE/integration/bookings.test.ts > lets a coach mark attendance once the session started` (second attempt → 409) | ✅ COMPLIANT |
| Member is redirected | `FE/RequireRole.test.tsx > redirects to the fallback route when the role is not allowed` | ⚠️ PARTIAL — guard-level only; no `/staff/my-sessions` route-level test |
| API forbidden shows an error | `FE/coach-console.test.tsx > renders a forbidden state instead of the agenda on a 403` | ✅ COMPLIANT |

### frontend-shell (6 compliant / 1 partial)

| Scenario | Test | Result |
|---|---|---|
| Staff routes render inside the staff layout | `FE/staff-shell.test.tsx > lands an admin on the catalog and lists every admin destination` + chrome-persistence test | ✅ COMPLIANT |
| Nested gate blocks a forbidden destination | `FE/staff-shell.test.tsx > redirects a coach away from the admin catalog` | ✅ COMPLIANT |
| Guest is sent to login | `FE/RequireRole.test.tsx > redirects guests to the login page` | ⚠️ PARTIAL — guard-level only; no `/staff` URL test |
| Member tree is unaffected | `FE/lazy-routes.test.tsx > loads the guarded member tree with the booking agenda for a member` | ✅ COMPLIANT |
| Chrome persists across staff routes | `FE/staff-shell.test.tsx > keeps the chrome mounted and marks the active destination across routes` | ✅ COMPLIANT |
| Header reflects the active route | `FE/staff-shell.test.tsx > keeps the chrome mounted and marks the active destination across routes` | ✅ COMPLIANT |
| Role filtering governs navigation | `FE/staff-shell.test.tsx > lists only coach destinations and lands on the schedule` + reception test | ✅ COMPLIANT |

### reception-console (6 compliant / 3 partial / 4 untested)

| Scenario | Test | Result |
|---|---|---|
| Today's sessions are listed | `FE/reception-console.test.tsx > lists today's sessions in start-time order and marks cancelled ones` | ✅ COMPLIANT |
| Selecting a session reveals its roster | `FE/reception-console.test.tsx > reveals the selected roster inline without hiding the rail` | ✅ COMPLIANT |
| Cancelled sessions are distinguishable | `FE/reception-console.test.tsx > lists today's sessions in start-time order and marks cancelled ones` | ✅ COMPLIANT |
| Search by name or email | `FE/reception-console.test.tsx > looks up active members by name or email and hides inactive accounts` | ✅ COMPLIANT |
| No match is an empty state | (none found) | ❌ UNTESTED — empty branch exists (`"No members match that search."`) but no zero-result test |
| Tenant isolation | `BE/integration/users.test.ts > never returns users from another tenant` | ⚠️ PARTIAL — server covered; no desk-level test |
| Lookup failure | (none found) | ❌ UNTESTED — generic error + retry branch has no test |
| Check in a member at the desk | `FE/reception-console.test.tsx > checks a member in at the desk and confirms the change` | ✅ COMPLIANT |
| Mark a no-show | (none found) | ❌ UNTESTED |
| Check-in before the window is rejected | `FE/coach-console.test.tsx > surfaces the window rejection and keeps the booking unchanged` | ⚠️ PARTIAL — shared `SessionRoster` path; no reception-specific test |
| Waitlist is visible but not checkable | `FE/reception-console.test.tsx > reveals the selected roster inline without hiding the rail` | ⚠️ PARTIAL — renders `#1`; does not assert the waitlist row has no attendance actions |
| Coach is redirected from the desk | (none found) | ❌ UNTESTED — router allow list excludes `coach`; no direct `/staff/desk` test |
| API forbidden shows an error | `FE/reception-console.test.tsx > renders a forbidden state instead of desk data on a 403` | ✅ COMPLIANT |

### staff-shell (9 compliant / 1 partial / 2 untested)

| Scenario | Test | Result |
|---|---|---|
| Admin sees every destination | `FE/staff-shell.test.tsx > lands an admin on the catalog and lists every admin destination` | ✅ COMPLIANT |
| Coach sees only coach destinations | `FE/staff-shell.test.tsx > lists only coach destinations and lands on the schedule` | ✅ COMPLIANT |
| Chrome persists across staff routes | `FE/staff-shell.test.tsx > keeps the chrome mounted and marks the active destination across routes` | ✅ COMPLIANT |
| Mobile drawer is temporary | `FE/staff-shell.test.tsx > closes the temporary drawer after a mobile selection` | ✅ COMPLIANT |
| Forbidden staff URL redirects | `FE/staff-shell.test.tsx > redirects a coach away from the admin catalog` | ✅ COMPLIANT |
| Guest cannot reach staff | `FE/RequireRole.test.tsx > redirects guests to the login page` | ⚠️ PARTIAL — guard-level only; no `/staff` route test |
| Dual-role user keeps both areas | (none found) | ❌ UNTESTED — implementation passes both gates; no combined-role test |
| Admin lands on the catalog | `FE/staff-shell.test.tsx > lands an admin on the catalog and lists every admin destination` | ✅ COMPLIANT |
| Coach lands on their schedule | `FE/staff-shell.test.tsx > lists only coach destinations and lands on the schedule` | ❌ UNTESTED + **functionally non-compliant** — test only asserts the `Schedule` heading; `SchedulePage` calls `useAgenda(from, to, { includeCancelled })` with **no `coachId`**, so a coach sees every tenant session, not their own |
| Reception lands on the desk | `FE/staff-shell.test.tsx > lands reception on the desk with only the desk destination` | ✅ COMPLIANT |
| API forbidden is an error state | `FE/staff-activities.test.tsx`, `admin-schedule.test.tsx`, `admin-team.test.tsx`, `coach-console.test.tsx`, `reception-console.test.tsx` 403 cases | ✅ COMPLIANT |
| Empty data is distinct from errors | `FE/staff-activities.test.tsx > creates a valid activity…` (asserts the empty catalog message) | ✅ COMPLIANT |

**Compliance summary**: 57/74 scenarios compliant · 9/74 partial · 8/74 untested.

## Correctness (Static Evidence)

| Requirement | Status | Notes |
|---|---|---|
| Role-aware staff shell | ✅ Implemented | `features/staff/nav.ts` destinations + `staffHomeForRoles`; `StaffLayout` AppBar + permanent/temporary `Drawer`; `hasAnyRole` lets `super_admin` through every gate |
| Per-child route gates | ✅ Implemented | `src/app/router.tsx`: `/staff` area gate + `StaffRoute allow=[...]` per child; forbidden URL → `/staff` → home |
| Default staff landing | ⚠️ Partial | Redirect targets correct; coach lands on `/staff/schedule` which is **tenant-wide**, not filtered to the coach |
| Admin activity catalog CRUD | ⚠️ Partial | List/active toggle, create/edit dialogs, client validation, deactivate confirmation, toast feedback; **`defaultCoachId` picker omitted** (declared deviation; backend still validates coach ids) |
| Weekly schedule management | ✅ Implemented | Week nav, cancelled opt-in, start-ordered table, create/edit, cancel with reason, `CAPACITY_BELOW_BOOKED` surfaced in the dialog |
| Recurrence generation | ✅ Implemented | Full rule form; toast reports created/skipped; backend re-run skips all occurrences |
| Team and invitations | ⚠️ Partial | Invitations list/invite/revoke, no `super_admin` option, duplicate error surfaced, staff list with roles/status; staff list filters members **client-side** over `limit: 50` |
| Coach roster + attendance | ✅ Implemented | `SessionRoster` shows member name/email, status, optimistic `attended`/`no_show` with snapshot rollback; `409 SESSION_NOT_STARTED` surfaced without mutation |
| Reception lookup + desk check-in | ✅ Implemented | Today rail (start order), inline roster, member search, active-client filter, check-in; waitlist is read-only |
| `GET /users` RBAC + isolation | ✅ Implemented | `router.use(authenticate, requireTenant)`, `requireRole('reception','coach','admin')` (+`super_admin` bypass); token tenant filter; `.select('name email roles status')`; limit 20 default / 50 max |
| Roster/waitlist enrichment | ✅ Implemented | `resolveMembers()` batch `UserModel.find({_id:{$in}, tenantId})` after sorting; missing/foreign → `null`; ordering and positions untouched |
| Attendance window single source | ✅ Implemented | `attendanceOpensAt()` is the only call site (in `bookings.service.ts`); `now < opensAt` makes the boundary inclusive; `0` → `startAt` |
| `ATTENDANCE_WINDOW_MINUTES` | ✅ Implemented | `z.coerce.number().int().nonnegative().default(30)`; invalid values name the key and `loadEnv` exits 1 |
| `ForbiddenState` on every staff page | ✅ Implemented | Activities via `QueryStateBoundary`; Desk/MySessions/Schedule/Team explicit `isForbidden()` checks; all five have 403 tests |
| MUI `Table`, no data grid | ✅ Implemented | `DataTable` wraps `@mui/material/Table`; no `@mui/x-data-grid` in any manifest or source |
| No role-change endpoint | ✅ Verified | No `PATCH /users` client or route; `modules/users` exposes `GET /` only; Team assigns roles only at invite time |
| Chunk budget | ✅ Verified | Largest chunk 328.27 kB decimal / 320.58 KiB raw; bundle-size gate passes |

## Coherence (Design)

| Decision | Followed? | Notes |
|---|---|---|
| Permanent `Drawer` on `md+`, temporary below; nav filtered by `hasAnyRole` | ✅ Yes | `StaffLayout.tsx` |
| Union gate on layout + `RequireRole` per child; index → `staffHomeForRoles` | ✅ Yes | `router.tsx` |
| `QueryStateBoundary` → `ForbiddenState` on `ApiError.status === 403` | ✅ Yes | Shared component |
| MUI `Table` + `DataTable`, no `@mui/x-data-grid` | ✅ Yes | No dependency added |
| `attendanceOpensAt(startAt, env.ATTENDANCE_WINDOW_MINUTES)` only in `markAttendance` | ✅ Yes | Sole call site |
| Sort, then batch `UserModel.find({_id:{$in}, tenantId})`; no `$lookup` | ✅ Yes | `member-lookup.ts` |
| New `modules/users`, one `GET /` (`search`, `roles`, `limit` 20/max 50) | ✅ Yes | Mounted once under `API_BASE_PATH`; unprefixed `/users` → 404 |
| Defer `PATCH /users/:id` | ✅ Yes | No endpoint or client |
| `staleTime`: catalog/schedule 60 s, rosters 15 s, users 60 s | ⚠️ Partial | Catalog 60 s, rosters 15 s, users 60 s; sessions agenda is 30 s (pre-existing), so the schedule is not 60 s |
| Default coach picker | ❌ Not followed | Declared deviation; the activity form has no `defaultCoachId` field |
| Placeholder pages as separate lazy modules | ✅ Yes | Declared deviation; supports later replacement |
| Schedule read-only for coaches | ✅ Yes | Write controls hidden unless `admin`; session writes require `admin`/`reception` |
| `member: null` outside enriched reads | ✅ Yes | Shared view type; only roster/waitlist reads resolve identity |

## Review Workload (slice overages)

| Slice | Forecast | Measured | Result |
|---|---|---|---|
| S1 | ~500 | 1,184 impl + 430 tests (1,589 insertions, 22 files) | ⚠️ Over budget |
| S2a | ~420 (apply report ~761) | ~760 impl+tests; 1,880 insertions including planning/spec docs | ⚠️ Over budget |
| S2b | ~360 (~860 actual) | 870 impl + 672 tests (1,507 insertions) | ⚠️ Over budget |
| S3 | ~600 (~1,380 actual) | 1,390 impl + 639 tests (2,001 insertions) | ⚠️ Over budget |

All four slices exceed the 400-line review budget (and the 800-line slice budget). The work units remain coherent and independently revertible; no remote/PR exists, so this is a review-load risk rather than a branch-state problem.

## Issues Found (Round 1 — before the fix)

### CRITICAL

1. **UNTESTED — `coach-console` / "Empty agenda is explicit".** `MySessionsPage` renders `"No sessions assigned in this range."`, but no test mounts the page with an empty agenda. A successful zero-row response is therefore unproven against the "empty is not an error" requirement.
2. **UNTESTED — `coach-console` / "Mark a member as no-show".** The `No show` button, `AttendanceStatus = 'no_show'`, and the backend enum exist, but no test completes a successful `no_show` transition at either layer.
3. **UNTESTED — `reception-console` / "No match is an empty state".** The lookup empty branch exists but no test searches for a term that returns zero members.
4. **UNTESTED — `reception-console` / "Lookup failure".** `QueryStateBoundary` has a generic error + retry state, but only the `403` path is tested.
5. **UNTESTED — `reception-console` / "Mark a no-show".** Same gap as coach item 2, now on the desk surface.
6. **UNTESTED — `reception-console` / "Coach is redirected from the desk".** The route `allow={['reception','admin']}` excludes coaches, but no test requests `/staff/desk` as a coach.
7. **UNTESTED — `staff-shell` / "Dual-role user keeps both areas".** The independent member/staff gates permit a `['member','coach']` actor in both trees, but no test exercises that combined role.
8. **UNTESTED + NON-COMPLIANT — `staff-shell` / "Coach lands on their schedule".** `staffHomeForRoles` correctly redirects a coach to `/staff/schedule`, but `SchedulePage` calls `useAgenda(from, to, { includeCancelled })` with no `coachId`, so the coach sees every tenant session. The existing test only asserts the `Schedule` heading. Fix either the page (`coachId: canManage ? undefined : user?.id`) or the landing (`/staff/my-sessions`), then assert the agenda query includes the coach filter.

Remediation for 1–7 is test-only (small additions to `coach-console.test.tsx`, `reception-console.test.tsx`, `staff-shell.test.tsx`). Item 8 requires a production-code change before it can be tested.

### WARNING

1. **`npm run format:check` fails in 8 files** (users router, 3 backend tests, sessions hooks, `SchedulePage`, `TeamPage`, `admin-schedule.test.tsx`). Trivially fixed with `npm run format`; it is a repo gate and was green on the previous change.
2. **Slice review overages** — S1 ~1,589, S2a ~1,880 (incl. planning docs), S2b ~1,507, S3 ~2,001 changed lines versus 500/420/360/600 forecasts. Recorded for review-load planning; chained PRs were correctly used.
3. **Default coach picker omitted** — the `admin-console` requirement enumerates `default coach` among the catalog fields; the form has no picker and `ActivityInput` has no `defaultCoachId`. Declared as deferred, backend validation still exists.
4. **Design deviation: schedule `staleTime`** — design specifies 60 s for the schedule; the sessions agenda remains at 30 s (pre-existing). Low impact, no spec break.
5. **PARTIAL scenario coverage (9 scenarios)** — listed in the matrix; each has a passing test that covers only part of the scenario (color validation, waitlist multi-entry order, roster error/retry, guard-level redirects, tenant isolation at the desk, reception window rejection via the shared roster, waitlist action absence).

### SUGGESTION

1. **Test-timeout mitigation.** `tests/setup.ts` raises `asyncUtilTimeout` to 5 s and `vitest.config.ts` sets `testTimeout: 15_000` for cold lazy chunks under parallel jsdom workers. This is a pragmatic stabilization, not a behavioral assertion; consider `pool: 'vmThreads'` or `isolate: false` (Vitest's own recommendation) to reduce the need for inflated timeouts.
2. **Client-side inactive/staff filtering.** `DeskPage` hides non-`active` users in the browser and `TeamPage` drops pure-member accounts in the browser because `GET /users` has no `status` filter. Sending `status=active` and the staff role list to the API would enforce the rule once, not per consumer. Note the related edge: Team requests `limit: 50` without a role filter, so a tenant with more than 50 accounts could truncate the staff list; a server-side `roles` filter removes that risk.
3. **Add tests for the 8 untested scenarios** (items 1–8 above) before re-verifying.
4. **Cover the `color: orange` validation branch** and assert the client rejects it without a request, matching the `admin-console` scenario wording.
5. **Add a waitlist multi-entry order test** and a `member: null` assertion for an unresolvable waitlist entry (roster already has both).
6. **Consider `status` as a first-class `GET /users` filter**; the backend spec does not require it, but two consoles currently duplicate the filter.
7. **`loadEnv` exit test** currently proves the mechanism with a missing `PORT`; add an `ATTENDANCE_WINDOW_MINUTES="soon"` case to bind the key to the exit path directly.

## Verdict (Round 1 — before the fix)

**FAIL**

All 32 tasks are complete, typecheck/lint/build and both suites pass with the expected real counts (FE 125, BE 199), the bundle stays under 500 kB, and every core surface (shell, catalog, schedule, team, coach roster, reception desk, `GET /users`, enrichment, attendance window) is implemented coherently. The change fails verification because 8 required spec scenarios have no runtime covering test and one of them — the coach `/staff` landing — is also functionally wrong: the coach lands on a tenant-wide schedule instead of their own. Add the missing tests, apply the coach-filter fix, and run `npm run format`, then re-verify; the verdict should move to PASS WITH WARNINGS.

---

## Re-verification — Fix Round (2026-10-21)

**Mode**: Standard (Strict TDD off — unchanged; no test-first checks run).
**Scope**: targeted fix only. Commits `a300d5d` (coach schedule scoping + staff-shell tests), `1c8016f` (empty states + no-show tests), `baad27f` (Prettier). No production code changed beyond `SchedulePage.tsx` and formatting-only diffs.
**Artifact store**: openspec (this file).

### Commands re-run (real output)

| Command | Result |
|---|---|
| `npm run typecheck` | ✅ exit 0 (backend + frontend, incl. `tsconfig.node.json`) |
| `npm run lint` | ✅ exit 0 (both workspaces) |
| `npm test` | ✅ exit 0 (BE 20 files / 199 tests · FE 21 files / 132 tests) |
| `npm test -w delta-gim-backend` | ✅ 20 files / **199 tests** passed (25.93s) |
| `npm test -w delta-gim-front-end` | ✅ 21 files / **132 tests** passed (11.81s) |
| `npm run build` | ✅ exit 0; bundle-size gate passed, largest chunk `vendor-mui` 320.58 kB |
| `npm run format:check` | ✅ exit 0 — `All matched files use Prettier code style!` |

FE count moved from 125 → **132** (+7 net-new tests), matching the seven scenario additions. BE stayed at **199** (no backend changes were required). No test was skipped.

### Fix confirmation 1 — coach schedule scoping

- `SchedulePage.tsx` now derives `canManage = hasAnyRole(roles, ['admin'])` and passes `coachId: canManage ? null : (user?.id ?? null)` into `useAgenda`, with `enabled: canManage || coachId !== null`.
- `getAgenda()` (`features/sessions/api.ts`) only appends `coachId` when truthy; the backend already filters by `coachId` **and** the token tenant (`sessions.service.ts` + `tests/integration/sessions.test.ts > filters by activity and coach and ignores a spoofed tenant header`).
- `FE/staff-shell.test.tsx > lists only coach destinations and lands on the schedule filtered to the coach` asserts the outgoing request contains `coachId=user-coach`.
- Role behavior check: `admin` and `super_admin` (via `hasAnyRole` bypass) remain tenant-wide. `reception` has **no** schedule access (`router.tsx` allow list is `['coach','admin']`; the drawer omits Schedule), so there is no reception tenant-wide schedule view to regress — the phrase "reception stays tenant-wide" is moot because reception never reaches this page.

### Fix confirmation 2 — seven previously untested scenarios

Each new test mounts the real route/page with the real router and either renders the state or drives `userEvent` interactions:

| Previously untested scenario | Covering test | Evidence |
|---|---|---|
| coach-console / Empty agenda is explicit | `FE/coach-console.test.tsx > shows an explicit empty state when the coach has no sessions` | renders empty agenda, asserts `"No sessions assigned in this range."` and **not** the forbidden state |
| coach-console / Mark a member as no-show | `FE/coach-console.test.tsx > marks a member as no-show and confirms the change` | clicks `No show`, asserts toast + `No-show` chip, asserts PATCH body `{ status: 'no_show' }` |
| reception-console / No match is an empty state | `FE/reception-console.test.tsx > shows an empty state when no member matches the search` | types a zero-result query, asserts `"No members match that search."` |
| reception-console / Lookup failure | `FE/reception-console.test.tsx > shows a retryable error when the member lookup fails` | forces a 500, asserts error state, clicks `Retry`, asserts a refetch happened |
| reception-console / Mark a no-show | `FE/reception-console.test.tsx > marks a member as no-show at the desk` | selects a rail session, clicks `No show`, asserts toast + `No-show` + PATCH body |
| reception-console / Coach is redirected from the desk | `FE/staff-shell.test.tsx > redirects a coach away from the desk route` | requests `/staff/desk` as coach, asserts redirect to `/staff/schedule` and no Desk heading |
| staff-shell / Dual-role user keeps both areas | `FE/staff-shell.test.tsx > lets a dual member-and-coach user keep both areas` | `['member','coach']` actor navigates `/member` → `/staff` → `/member`, both trees render |

The eighth Round 1 blocker (coach landing) is resolved by the production fix above and asserted in the same coach landing test.

### Updated spec compliance

**65/74 scenarios compliant · 9/74 partial · 0/74 untested.** The 9 PARTIAL scenarios are the same as Round 1 (partial coverage still passes): invalid-form `color` branch, waitlist multi-entry order, coach roster generic error/retry (only 403 covered), two guard-level redirects (`RequireRole` only), desk tenant isolation (server-level only), reception window rejection via the shared roster, and waitlist action absence at the desk.

### Remaining issues

**CRITICAL**: None.

**WARNING**
1. **Slice review overages** — S1 ~1,589, S2a ~1,880 (incl. planning docs), S2b ~1,507, S3 ~2,001 changed lines versus 500/420/360/600 forecasts. Review-load risk only; work units remain coherent and revertible, and no remote/PR exists.
2. **Nine PARTIAL scenarios** — listed above; each has a passing test that covers only part of the scenario.
3. **Default coach picker omitted** — `default coach` is enumerated in the `admin-console` requirement but the activity form has no `defaultCoachId` field (declared deviation; backend validation still exists).
4. **Design deviation: schedule `staleTime`** — design specifies 60 s; the sessions agenda remains at 30 s (pre-existing). Low impact, no spec break.

**SUGGESTION**
1. **Test-timeout mitigation** — `tests/setup.ts` raises `asyncUtilTimeout` to 5 s and `vitest.config.ts` sets `testTimeout: 15_000` for cold lazy chunks. Vitest itself suggests `pool: 'vmThreads'` or `isolate: false`.
2. **Client-side inactive/staff filtering** — `DeskPage` and `TeamPage` filter in the browser because `GET /users` has no `status`/role filter; `TeamPage` also requests `limit: 50` without a role filter, which could truncate a large tenant.
3. **Cover the `color: orange` validation branch** and assert the client rejects it without a request.
4. **Add a waitlist multi-entry order test** and a `member: null` assertion for an unresolvable waitlist entry.
5. **Consider `status` as a first-class `GET /users` filter** to remove duplicated client-side filtering.
6. **Add an `ATTENDANCE_WINDOW_MINUTES="soon"` `loadEnv` exit case** to bind the key directly to the exit path.
7. **Make the schedule predicate role-explicit** — `coachId = canManage ? null : user.id` is correct today because only coach/admin reach the page, but a future non-coach role granted schedule access would be scoped to its own (empty) agenda. Prefer `roles.includes('coach') && !canManage` when the route grows.

### Re-verification verdict

**PASS WITH WARNINGS**

All eight Round 1 CRITICALs are resolved: the coach schedule is filtered to the coach (with the filter asserted and backend behavior already covered), all seven missing scenarios now have passing tests that render and interact with the real UI, and `format:check` is green. Every gate command passes with the expected counts (FE 132, BE 199), and the remaining findings are non-blocking review-load, partial-coverage, and design-deviation items. The change is ready for `sdd-archive`.
