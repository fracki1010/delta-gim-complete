# Apply Progress: Staff Panel

## Context

| Field | Value |
|---|---|
| Change | `staff-panel` |
| Slice | S1 — staff shell + admin catalog (FE) · S2a — directory + enrichment + window (BE) |
| Artifact store | openspec |
| Mode | Standard (Strict TDD disabled; tests additive) |
| Delivery | force-chained · stacked-to-main · 800-line budget |
| Branch | `feat/staff-panel-2a-users-window` (stacked on `feat/staff-panel-1-shell-catalog`, local only) |
| Status | 17/17 S1 + S2a tasks complete — S2a ready for verify |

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

## Verification

| Command | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm run lint` | Pass |
| `npm test` (frontend, S1) | 17 files / 104 tests pass |
| `npm run build` (frontend, S1) | Pass; bundle check passes, largest chunk `vendor-mui` 312.80 kB raw |
| `npm test` (backend, S2a) | 20 files / 199 tests pass |

## Deviations from Design

- **Default coach picker deferred.** The directory client (`GET /users`) lands in S2a, so the S1 form omits `defaultCoachId`. Editing omits the field from `PATCH`, which preserves any existing value server-side; backend still validates coach ids. The picker should be added with the S2a directory client.
- **Placeholder pages are separate files.** `DeskPage`, `SchedulePage`, `MySessionsPage`, and `TeamPage` are individual lazy modules so S2b/S3 replace them without touching the shell.
- **`QueryStateBoundary` folder.** Task 1.4 did not name a path; it lives beside the other shared staff components and `DataTable` renders the empty row state so empty results never look like permission failures.
- **`member` is `null` outside enriched reads.** `BookingView` and `WaitlistEntryView` share one view type, so book/attendance/join responses carry `member: null`; only the staff roster and waitlist reads resolve identities, as the specs require.
- **Zero-window test injects the window.** The runtime env is validated once at boot, so the `0` scenario is covered at the service boundary via `createBookingService({ attendanceWindowMinutes: 0 })` instead of re-importing `config/env.ts`.

## Workload / PR Boundary

- Mode: chained PR slice (stacked-to-main).
- Current work unit: S2a — user directory, roster/waitlist enrichment, attendance window, backend only.
- Boundary: starts from `feat/staff-panel-1-shell-catalog`; ends with `GET /users`, enriched staff rosters, and the configurable attendance window. No coach/reception consoles (S2b), schedule/team (S3), or `PATCH /users`.
- Review budget: S2a adds ~330 implementation lines plus additive tests; the slice stays a single deliverable unit and no remote/PR was created.
- Rollback: revert the four S2a commits; rosters lose `member`, `/users` disappears, and `ATTENDANCE_WINDOW_MINUTES=0` restores the legacy post-start rule without a revert.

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

## Remaining Tasks

- [ ] S2b — coach and reception consoles (frontend).
- [ ] S3 — weekly schedule and invitations/team (frontend).
