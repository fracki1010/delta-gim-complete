# Apply Progress: Staff Panel

## Context

| Field | Value |
|---|---|
| Change | `staff-panel` |
| Slice | S1 — staff shell + admin catalog (FE) · S2a — directory + enrichment + window (BE) · S2b — coach and reception consoles (FE) · S3 — weekly schedule + invitations/team (FE) |
| Artifact store | openspec |
| Mode | Standard (Strict TDD disabled; tests additive) |
| Delivery | force-chained · stacked-to-main · 800-line budget |
| Branch | `feat/staff-panel-3-schedule-team` (stacked on `feat/staff-panel-2b-consoles`, local only) |
| Status | 32/32 tasks through S3 complete — S3 ready for verify |

## Completed Tasks

- [x] 1.1 `features/staff/nav.ts` — destinations, `allow`, `staffHomeForRoles`, subtitles.
- [x] 1.2 `layouts/StaffLayout.tsx` — app bar, permanent/temporary `Drawer`, role filtering, active item.
- [x] 1.3 Shared staff components: `DataTable`, `FormDialog`, `ConfirmDialog`, `StatusChip`, `ForbiddenState`.
- [x] 1.4 `QueryStateBoundary` — `403` → `ForbiddenState`; empty stays a normal empty result.
- [x] 1.5 `features/activities/*` — inactive list, create/update/deactivate, validation, `queryKeys.activities.list`.
- [x] 1.6 `features/staff/pages/ActivitiesPage.tsx` — table, dialogs, validation, confirmation, feedback.
- [x] 1.7 `app/router.tsx` — lazy `/staff` children, per-child `RequireRole`, index → `staffHomeForRoles`.
- [x] 1.8 Tests — `tests/staff-shell.test.tsx`, `tests/staff-activities.test.tsx`, `tests/lazy-routes.test.tsx`.
- [x] 1.9 Verified `npm test` and `npm run build` (all chunks <500 kB).

### Slice S2a — Directory + enrichment + window (backend)

- [x] 2.1 `config/env.ts`: `ATTENDANCE_WINDOW_MINUTES` (int ≥0, default `30`; invalid values fail fast naming the key).
- [x] 2.2 `modules/bookings/attendance-window.ts`: `attendanceOpensAt(startAt, minutes)`, `0` → `startAt`.
- [x] 2.3 `bookings.service.ts` uses the helper; `409 SESSION_NOT_STARTED` kept before the window, role gate unchanged.
- [x] 2.4 `modules/users/{routes,controller,service,schemas}.ts`: staff-only `GET /users`, token tenant, `search`/`roles`/`limit` 20 default / 50 max, identity fields only.
- [x] 2.5 Mounted once in `app.ts` under `API_BASE_PATH`; unprefixed `/users` stays structured `404`.
- [x] 2.6 Booking/waitlist views enriched via batch `UserModel.find({_id:{$in}, tenantId})` after sorting; unresolved and foreign members are `null`.
- [x] 2.7 Tests: `env.test.ts`, `attendance-window.test.ts` (−30/−31/−20/0), `users.test.ts` (RBAC/isolation/secrets), roster/waitlist order.
- [x] 2.8 Verified `npm test` (20 files / 199 tests).

### Slice S2b — Coach and reception consoles (frontend)

- [x] 3.1 `bookings/*` roster + `useMarkAttendance` (optimistic, snapshot rollback); `waitlist/*` session roster; `sessions/*` `coachId` + `includeCancelled` filters.
- [x] 3.2 `features/users/*` directory client; `queryKeys.users.list`, `bookings.roster(All)`, `waitlist.roster(All)`, filtered `sessions.agenda`.
- [x] 3.3 `MySessionsPage` — own agenda, day/week navigation, cancelled opt-in, member roster and attendance.
- [x] 3.4 `DeskPage` — today rail ordered by start, inline roster, member lookup, check-in, read-only waitlist.
- [x] 3.5 Placeholders replaced; `RequireRole` kept; page-level `403` → `ForbiddenState`; `409 SESSION_NOT_STARTED` surfaced without mutating.
- [x] 3.6 Tests — `tests/coach-console.test.tsx` (5) and `tests/reception-console.test.tsx` (5).
- [x] 3.7 Verified `npm test` (19 files / 114 tests) and `npm run build` (largest chunk 320.58 kB).

### Slice S3 — Weekly schedule + invitations/team (frontend)

- [x] 4.1 `sessions/*` gained detail/create/update/cancel/generate clients, an `activityId` agenda filter and `queryKeys.sessions.detail`; writes invalidate every agenda window and cached rosters.
- [x] 4.2 `features/team/*` lists, creates (role fixed at invite time) and revokes invitations with `queryKeys.invitations.all`.
- [x] 4.3 `SchedulePage` replaces the placeholder: week navigation, cancelled toggle, start-ordered table, create/edit dialogs and `CAPACITY_BELOW_BOOKED` surfaced in the dialog.
- [x] 4.4 Recurrence dialog generates weekly rules, reports created/skipped counts, and an identical rerun reports every occurrence as skipped.
- [x] 4.5 `TeamPage` replaces the placeholder: pending invitations with revoke, invite dialog without `super_admin`, and a staff-only directory with roles and status.
- [x] 4.6 Placeholders replaced; existing `RequireRole` gates kept; both pages render `ForbiddenState` on `403`.
- [x] 4.7 Tests — `tests/admin-schedule.test.tsx` (5) and `tests/admin-team.test.tsx` (6).
- [x] 4.8 Verified `npm test` (21 files / 125 tests) and `npm run build` (largest chunk `vendor-mui` 320.58 kB); no `@mui/x-data-grid`, no `PATCH /users`.

## Files Changed

| File | Action | What Was Done |
|---|---|---|
| `src/features/staff/nav.ts` | Created | Role-filtered destinations, subtitle lookup, staff home resolution. |
| `src/layouts/StaffLayout.tsx` | Modified | Persistent chrome with responsive `Drawer` and active destination. |
| `src/features/staff/components/*.tsx` | Created | Table, form dialog, confirm dialog, status chip, forbidden and query-state boundaries. |
| `src/features/staff/pages/ActivitiesPage.tsx` | Created | Admin catalog table, create/edit dialog, deactivate confirmation, toast feedback. |
| `src/features/staff/pages/{Desk,Schedule,MySessions,Team}Page.tsx` | Created | Lazy placeholders for S2b/S3 destinations. |
| `src/features/activities/{api,hooks,types,validation}.ts` | Modified/Created | Catalog CRUD client, query hooks, form types and validation. |
| `src/lib/query-keys.ts` | Modified | `activities.list(includeInactive)`. |
| `src/app/router.tsx` | Modified | Staff route tree, nested gates, `staffHomeForRoles` index redirect. |
| `tests/staff-shell.test.tsx` | Created | Nav filtering, landing redirects, forbidden URL, chrome persistence, mobile drawer. |
| `tests/staff-activities.test.tsx` | Created | List/toggle, create, invalid form, edit, deactivate, `403` state. |
| `tests/lazy-routes.test.tsx` | Modified | Lazy staff catalog route for an admin. |
| `delta-gim-backend/src/config/env.ts` | Modified | `ATTENDANCE_WINDOW_MINUTES` (int ≥0, default 30). |
| `delta-gim-backend/.env.example` | Modified | Documents the window and its `0` semantics. |
| `delta-gim-backend/src/modules/bookings/attendance-window.ts` | Created | `attendanceOpensAt()` single source of truth for the pre-start window. |
| `delta-gim-backend/src/modules/bookings/bookings.service.ts` | Modified | Window check + roster member enrichment after sorting. |
| `delta-gim-backend/src/modules/bookings/bookings.schemas.ts` | Modified | `BookingView.member`. |
| `delta-gim-backend/src/modules/users/*` | Created | Schemas, service, controller, router, batch member lookup. |
| `delta-gim-backend/src/modules/waitlist/waitlist.service.ts` | Modified | Waitlist member enrichment preserving FIFO positions. |
| `delta-gim-backend/src/modules/waitlist/waitlist.schemas.ts` | Modified | `WaitlistEntryView.member`. |
| `delta-gim-backend/src/app.ts` | Modified | Mounts `/users` once under the API prefix. |
| `delta-gim-backend/tests/unit/env.test.ts` | Modified | Window default/override/invalid cases. |
| `delta-gim-backend/tests/unit/attendance-window.test.ts` | Created | −30/−31/−20/0 window boundaries. |
| `delta-gim-backend/tests/integration/users.test.ts` | Created | RBAC, tenant isolation, search/filter/limit, secret exposure. |
| `delta-gim-backend/tests/integration/bookings.test.ts` | Modified | Window enforcement + roster enrichment/order. |
| `delta-gim-backend/tests/integration/waitlist.test.ts` | Modified | FIFO order/positions + member enrichment. |
| `delta-gim-backend/tests/helpers/booking-fixtures.ts` | Modified | `seedUser` helper with the token's user id. |
| `src/features/bookings/{api,hooks,types}.ts` | Modified | Session roster read, attendance PATCH, optimistic attendance mutation with rollback, `member` identity. |
| `src/features/waitlist/{api,hooks,types}.ts` | Modified | Session waitlist read and `member` identity. |
| `src/features/sessions/{api,hooks}.ts` | Modified | `coachId` and `includeCancelled` agenda filters with stable keys. |
| `src/features/users/{types,api,hooks}.ts` | Created | Directory types, `GET /users` client, cached lookup hook. |
| `src/lib/query-keys.ts` | Modified | Users list, booking/waitlist roster keys, filtered agenda key. |
| `src/features/staff/components/SessionRoster.tsx` | Created | Shared booked roster, attendance actions, FIFO waitlist. |
| `src/features/staff/lib/agenda.ts` | Created | Local day key, day/week range math, session time formatting. |
| `src/features/staff/pages/MySessionsPage.tsx` | Modified | Coach agenda replaces the placeholder. |
| `src/features/staff/pages/DeskPage.tsx` | Modified | Reception rail, lookup, inline roster and check-in replace the placeholder. |
| `tests/coach-console.test.tsx` | Created | Own sessions, cancelled opt-in, roster/waitlist, attendance, window `409`, `403`. |
| `tests/reception-console.test.tsx` | Created | Today order, inline roster, lookup isolation, check-in, `403`. |
| `tests/setup.ts` | Modified | Testing Library async timeout for lazy route chunks under parallel workers. |
| `src/features/sessions/{api,hooks,types}.ts` | Modified | Detail/create/update/cancel/generate clients, `activityId` filter, write invalidation. |
| `src/features/staff/lib/session-form.ts` | Created | Session and recurrence form values, validation and request mapping. |
| `src/features/staff/pages/SchedulePage.tsx` | Modified | Week grid, create/edit/cancel dialogs, recurrence dialog with created/skipped report. |
| `src/features/team/{types,api,hooks}.ts` | Created | Invitation types, `GET/POST/DELETE /invitations` client and query hooks. |
| `src/features/staff/pages/TeamPage.tsx` | Modified | Invitations table, invite dialog (no `super_admin`), revoke, staff directory. |
| `src/lib/query-keys.ts` | Modified | `sessions.detail`, invitation keys, agenda `activityId` segment. |
| `tests/admin-schedule.test.tsx` | Created | Week order, cancelled toggle, create, capacity refusal, idempotent generation, `403`. |
| `tests/admin-team.test.tsx` | Created | Invitation/staff lists, invite, role options, duplicate error, revoke, `403`. |
| `vitest.config.ts` | Modified | 15 s per-test timeout for cold lazy route chunks under parallel jsdom workers. |

## Verification

| Command | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm run lint` | Pass |
| `npm test` (frontend, S2b) | 19 files / 114 tests pass |
| `npm run build` (frontend, S2b) | Pass; bundle check passes, largest chunk `vendor-mui` 320.58 kB raw |
| `npm test` (backend, S2a) | 20 files / 199 tests pass |
| `npm test` (frontend, S3) | 21 files / 125 tests pass |
| `npm run build` (frontend, S3) | Pass; bundle check passes, largest chunk `vendor-mui` 320.58 kB raw |
| `npm run format:check` (after remediation) | Pass — all matched files use Prettier |
| `npm test` (frontend, after remediation) | 21 files / 132 tests pass |
| `npm test` (backend, after remediation) | 20 files / 199 tests pass |

## Deviations from Design

- **Default coach picker deferred.** The directory client exists after S2a, but the S2b tasks do not touch the activity form, so the catalog still omits `defaultCoachId`. Editing omits the field from `PATCH`, which preserves any existing value server-side; backend still validates coach ids. The picker remains a follow-up, not part of the consoles.
- **Placeholder pages are separate files.** `DeskPage`, `SchedulePage`, `MySessionsPage`, and `TeamPage` are individual lazy modules so S2b/S3 replace them without touching the shell.
- **`QueryStateBoundary` folder.** Task 1.4 did not name a path; it lives beside the other shared staff components and `DataTable` renders the empty row state so empty results never look like permission failures.
- **`member` is `null` outside enriched reads.** `BookingView` and `WaitlistEntryView` share one view type, so book/attendance/join responses carry `member: null`; only the staff roster and waitlist reads resolve identities, as the specs require.
- **Zero-window test injects the window.** The runtime env is validated once at boot, so the `0` scenario is covered at the service boundary via `createBookingService({ attendanceWindowMinutes: 0 })` instead of re-importing `config/env.ts`.
- **S2b exceeded the line forecast.** The slice landed at roughly 860 implementation lines (plus 600 additive test lines) versus the 360 forecast. The day/week agenda, both rosters, lookup, and optimistic attendance could not stay in 360 without dropping spec scenarios. It remains one coherent deliverable; the overrun is recorded for verify/archive.
- **Directory lookup filters client-side for status.** `GET /users` exposes `status` but does not filter inactive accounts; the desk hides anything not `active`, and tenant isolation stays server-side.
- **Attendance responses are never merged.** The write returns `member: null`, so the mutation refetches the roster on settle instead of trusting the response identity.
- **Test setup raises the async timeout.** Router tests lazy-load route modules; `tests/setup.ts` now waits up to 5 s for query resolution so the parallel suite no longer fails on a cold chunk.
- **S3 also exceeded the line forecast.** The slice landed near 1,380 implementation lines (plus 573 additive test lines) versus the 600 estimate. Covering the week editor, session create/edit/cancel, recurrence generation and the invitation/team surfaces with MUI dialogs could not stay near 600; functionality follows the spec. The overrun is recorded for verify/archive.
- **Router was already ready.** S1 created `SchedulePage` and `TeamPage` as individual lazy modules under the correct `RequireRole` gates, so S3 replaced their contents and left `app/router.tsx` untouched.
- **Schedule is read-only for coaches.** The nav and route allow `coach` and `admin`, but session writes require `admin`/`reception`; the page hides create/edit/generate controls unless the actor holds `admin` (`super_admin` satisfies the helper).
- **Invitation role changes stay deferred.** Team assigns a role only when creating an invitation; active users are read-only and no `PATCH /users` client exists.
- **Staff directory filters pure members client-side.** `GET /users` is not role-filtered; Team keeps only actors with at least one non-member role so member accounts never appear in staff management.

## Workload / PR Boundary

- Mode: chained PR slice (stacked-to-main).
- Current work unit: S3 — weekly schedule and invitations/team, frontend only.
- Boundary: starts from `feat/staff-panel-2b-consoles`; ends with the session write/recurrence clients, `features/team`, `SchedulePage`, `TeamPage`, shared form helpers and the admin suites. No backend changes, no role changes for active users, no `@mui/x-data-grid`.
- Review budget: S3 adds ~1,380 implementation lines plus ~573 additive test lines, above the 600 forecast and the 800 slice budget. It stays one coherent deliverable (schedule + team) and no remote/PR was created; the overrun is a recorded risk for verify/archive.
- Rollback: revert the S3 commits; `SchedulePage` and `TeamPage` return to placeholders and the S1/S2 clients stay untouched.

## Commits

| Commit | Message |
|---|---|
| `d413eee` | `feat(staff): add shared table, dialog, and query-state components` |
| `591f2c8` | `feat(activities): add catalog CRUD client and admin catalog page` |
| `111d101` | `feat(staff-shell): wire role-aware routes and cover S1 flows` |
| `8c687e2` | `feat(config): add attendance window setting and opening helper` |
| `8226265` | `feat(bookings): allow attendance inside the configured window` |
| `414ebc1` | `feat(users): add staff-only tenant user directory` |
| `7345b93` | `feat(bookings): enrich rosters and waitlist with member identity` |
| `aaf30f4` | `feat(staff): add roster, directory, and filtered agenda clients` |
| `c475b86` | `feat(staff-consoles): add coach agenda and reception desk check-in` |
| `388e8e0` | `feat(sessions): add staff session writes and recurrence client` |
| `7b7a143` | `feat(team): add invitation client and hooks` |
| `9578b38` | `feat(staff-schedule): add weekly schedule and recurrence management` |
| `dc5864f` | `feat(staff-team): add invitation and staff directory management` |

## Verify Remediation (2026-10-21)

Targeted fix batch after `verify-report.md` returned FAIL. Scope covered only the
CRITICAL items and the formatting gate; no S3 extras, no role-change endpoints,
no backend changes.

### Non-compliant behavior fixed

- `SchedulePage` now derives `coachId` from the authenticated user when the actor
  is not an admin (`canManage ? null : user?.id`) and passes it to `useAgenda`.
  Admins and `super_admin` keep the tenant-wide week; a coach who lands on
  `/staff/schedule` requests only their own sessions. The query is disabled while
  a non-admin actor has no id.
- `tests/staff-shell.test.tsx` asserts the agenda request carries
  `coachId=user-coach` for a coach landing on `/staff`, so the filter is part of
  the runtime contract rather than only a heading check.

### Missing scenario tests added (7)

| Scenario | Test |
|---|---|
| Coach empty agenda is explicit | `coach-console.test.tsx > shows an explicit empty state when the coach has no sessions` |
| Coach marks `no_show` | `coach-console.test.tsx > marks a member as no-show and confirms the change` |
| Reception lookup no match | `reception-console.test.tsx > shows an empty state when no member matches the search` |
| Reception lookup failure | `reception-console.test.tsx > shows a retryable error when the member lookup fails` |
| Reception marks `no_show` | `reception-console.test.tsx > marks a member as no-show at the desk` |
| Coach is redirected from the desk | `staff-shell.test.tsx > redirects a coach away from the desk route` |
| Dual-role user keeps both areas | `staff-shell.test.tsx > lets a dual member-and-coach user keep both areas` |

All tests render the real router tree, interact through Testing Library, and
assert the resulting DOM or request payload (no vacuous assertions). The lookup
failure test also clicks `Retry` and asserts a second search request.

### Formatting

`npm run format` updated the 8 files flagged by the verify report (users router,
three backend tests, sessions hooks, `SchedulePage`, `TeamPage`,
`admin-schedule.test.tsx`). `npm run format:check` is green.

## Remaining Tasks

- None — all slices and the verify CRITICAL remediation are complete; ready for
  `sdd-verify`.
| `a300d5d` | `fix(staff-shell): scope the coach schedule to their own sessions` |
| `1c8016f` | `test(staff-consoles): cover empty states and no-show attendance` |
| `baad27f` | `style(format): apply prettier to workspace files` |
| `21bfb56` | `docs(openspec): record staff-panel verify remediation` |
