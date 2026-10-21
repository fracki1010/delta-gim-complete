# Apply Progress: Class Booking Backend

## Slice 1 — Activities (PR 1)

- **Branch**: `feat/class-booking-1-activities` (stacked-to-main, created from `main`)
- **Mode**: Standard (Strict TDD `false`; tests additive per `openspec/config.yaml`)
- **Boundary**: starts from clean `main`; ends with the tenant-scoped activity
  catalog mounted at `/api/activities` and a green suite. Sessions/recurrence
  (slice 2) and bookings/waitlist (slice 3) are intentionally NOT implemented.
- **Commit model**: work-unit conventional commits, local only (no remote, no PR).
- **Review budget**: ~730 changed lines including tests. Above the 400-line
  target and the tasks forecast (350–450); see Risks.

## Slice 2 — Sessions + Recurrence (PR 2)

- **Branch**: `feat/class-booking-2-sessions` (stacked-to-main, created from
  `feat/class-booking-1-activities`).
- **Mode**: Standard (Strict TDD `false`; tests additive per `openspec/config.yaml`).
- **Boundary**: starts at the slice 1 head; ends with the session model,
  DST-correct recurrence, tenant-scoped CRUD/agenda, idempotent weekly
  generation, and a green suite. Bookings/waitlist (slice 3) and the session
  cancellation cascade (task 3.7) are intentionally NOT implemented; `DELETE`
  only flips `status` to `cancelled`.
- **Commit model**: work-unit conventional commits, local only (no remote, no PR).
- **Review budget**: 1,608 changed lines including 664 test lines and the pinned
  dependency. Above the 400-line target and the 550–700 slice forecast; see
  Risks. Generation is the natural 2b split if reviewers want a smaller unit.

## Slice 1 — Completed Tasks

- [x] 1.1 `src/models/activity.ts`: fields, `timestamps`, indexes
  `{tenantId,isActive,category}` and `{tenantId,name}`; `color` matched against
  `#RRGGBB`; `isActive` defaults to `true`.
- [x] 1.2 `src/modules/activities/activity.schemas.ts`: zod `cross|cycle|other`
  enum, integer values ≥1, `#RRGGBB`, ObjectId params, partial update that
  rejects an empty patch, `includeInactive` query parsing, API view mapping.
- [x] 1.3 `src/modules/activities/activity.service.ts`: tenant-clamped CRUD,
  staff-resolved `includeInactive`, soft delete, same-tenant `coach` check with
  `404 COACH_NOT_FOUND`; reads use `.lean()`.
- [x] 1.4 `src/modules/activities/activity.controller.ts` + `activity.routes.ts`:
  authenticated + tenant-gated reads, `admin` writes, `validate` at the edge;
  mounted once on the `/api` router in `src/app.ts`.
- [x] 1.5 `tests/helpers/session.ts`: signs `dg_access` with the app token service
  and `csrf_token` with `createCsrfToken`; `tests/unit/models.test.ts` now checks
  the activity indexes and the `isActive` default.
- [x] 1.6 `tests/integration/activities.test.ts`: create/read/update/soft-delete,
  validation, `403` RBAC, member vs staff inactive visibility, spoofed
  `x-tenant-id`, cross-tenant `404`, and same/foreign-tenant coach assignment.

## Slice 1 — Files Changed

| File | Action | What Was Done |
|------|--------|---------------|
| `delta-gim-backend/src/models/activity.ts` | Created | Tenant-scoped `Activity` schema, categories, color pattern, catalog indexes. |
| `delta-gim-backend/src/modules/activities/activity.schemas.ts` | Created | Zod create/update/params/query schemas and `ActivityView` serialization. |
| `delta-gim-backend/src/modules/activities/activity.service.ts` | Created | Tenant CRUD, soft delete, coach validation, `.lean()` reads. |
| `delta-gim-backend/src/modules/activities/activity.controller.ts` | Created | HTTP mapping and staff-only inactive visibility. |
| `delta-gim-backend/src/modules/activities/activity.routes.ts` | Created | Auth/tenant pipeline, `admin` writes, validation. |
| `delta-gim-backend/src/app.ts` | Modified | Mounts the activities router once on the API router. |
| `delta-gim-backend/tests/helpers/session.ts` | Created | Signed access-token + CSRF session helper. |
| `delta-gim-backend/tests/unit/models.test.ts` | Modified | Activity index and default-state unit tests. |
| `delta-gim-backend/tests/integration/activities.test.ts` | Created | CRUD, RBAC, visibility, spoofed header, and tenancy coverage. |

## Slice 1 — Verification Evidence

| Check | Command | Result |
|-------|---------|--------|
| Backend tests | `npm test` (`delta-gim-backend/`) | 12 files / 104 tests passed |
| Typecheck | `npm run typecheck` | Clean |
| Lint | `npm run lint` | Clean |

## Slice 1 — Deviations from Design

None in behavior. The zod schema lives next to the module
(`src/modules/activities/activity.schemas.ts`) following the existing
`modules/invitations/invitation.schemas.ts` pattern, while the model lives in
`src/models/activity.ts` as designed.

## Slice 1 — Issues Found

None.

## Slice 1 — Risks

- **Review budget**: the slice is ~730 changed lines because the required
  integration coverage (visibility, spoofed header, cross-tenant, RBAC, coach
  validation) adds ~300 lines. Functionality is contained to the activity
  catalog, so the slice stays independently reviewable.
- `includeInactive` is resolved in the controller from token roles (services
  never read `req`); members receive only active templates even when the query
  asks otherwise.

## Slice 2 — Completed Tasks

- [x] 2.1 Added `luxon` runtime dependency and pinned `@types/luxon` devDependency.
- [x] 2.2 `src/models/scheduled-session.ts`: collection `sessions`, UTC
  `startAt`/`endAt`, `coachId` default `null`, `bookedCount` default `0`,
  `status`/`source` enums, agenda/status/activity/coach indexes, and the unique
  `{tenantId,activityId,coachId,startAt}` tuple (cancelled rows keep the slot).
- [x] 2.3 `src/modules/sessions/recurrence.ts`: weekly ISO weekdays, exception
  dates, inclusive 112-day cap (`RANGE_TOO_LARGE`), Luxon zone→UTC conversion;
  gap shifts forward, overlap picks the earlier instant, `endAt` is real elapsed
  duration.
- [x] 2.4 `sessions.schemas.ts` + `sessions.service.ts`: activity-duration and
  capacity defaults, same-tenant coach check (`404 COACH_NOT_FOUND`), stored
  `endAt`, 92-day agenda (`RANGE_TOO_LARGE`) with `availableSpots`, atomic
  capacity floor (`409 CAPACITY_BELOW_BOOKED`), and delete-as-cancel (no cascade
  yet). Reads use `.lean()`.
- [x] 2.5 `sessions.controller.ts` + `sessions.routes.ts`: `authenticate` +
  `requireTenant`, `admin|reception` writes, `/generate` declared before `/:id`,
  router mounted once on the `/api` router in `src/app.ts`.
- [x] 2.6 Generation uses unordered `bulkWrite` with `$setOnInsert` on the unique
  tuple and `timestamps: false`, returns `{created, skipped, sessions}`, skips
  existing/cancelled occurrences, and treats concurrent `E11000` write errors as
  skipped.
- [x] 2.7 `tests/unit/recurrence.test.ts` (DST gap/overlap, grid, exceptions,
  112-day boundary) plus `tests/unit/models.test.ts` (indexes/defaults) and
  `tests/integration/sessions.test.ts` (defaults, bounds, idempotency, no
  revival, capacity floor, RBAC, tenancy, spoofed header).

## Slice 2 — Files Changed

| File | Action | What Was Done |
|------|--------|---------------|
| `delta-gim-backend/package.json` / `package-lock.json` | Modified | Added `luxon` and `@types/luxon`. |
| `delta-gim-backend/src/models/scheduled-session.ts` | Created | Tenant-scoped `sessions` model with all agenda/unique indexes. |
| `delta-gim-backend/src/modules/sessions/recurrence.ts` | Created | Pure weekly expansion with 112-day cap and DST policy. |
| `delta-gim-backend/src/modules/sessions/sessions.schemas.ts` | Created | Zod create/update/generate/params/query schemas and view mapping. |
| `delta-gim-backend/src/modules/sessions/sessions.service.ts` | Created | Tenant CRUD, agenda, generation, capacity floor, cancel-only delete. |
| `delta-gim-backend/src/modules/sessions/sessions.controller.ts` | Created | HTTP mapping for agenda, CRUD, generation, cancellation. |
| `delta-gim-backend/src/modules/sessions/sessions.routes.ts` | Created | Auth/tenant pipeline, staff role gates, validation, `/generate` order. |
| `delta-gim-backend/src/app.ts` | Modified | Mounts the sessions router once on the API router. |
| `delta-gim-backend/tests/unit/recurrence.test.ts` | Created | DST, grid, exceptions, and horizon unit coverage. |
| `delta-gim-backend/tests/unit/models.test.ts` | Modified | Session index, uniqueness, collection, and default-state tests. |
| `delta-gim-backend/tests/integration/sessions.test.ts` | Created | CRUD, agenda bounds, idempotent generation, floor, RBAC, tenancy. |
| `delta-gim-backend/vitest.config.ts` | Modified | Serialized test files so concurrent in-memory Mongo instances fit the disk budget. |

## Slice 2 — Verification Evidence

| Check | Command | Result |
|-------|---------|--------|
| Backend tests | `npm test` (`delta-gim-backend/`) | 14 files / 134 tests passed |
| Typecheck | `npm run typecheck` | Clean |
| Lint | `npm run lint` | Clean |
| Build | `npm run build` | Clean |

## Slice 2 — Deviations from Design

No behavioral deviations. Two small additions/clarifications:

- Added `409 SESSION_CONFLICT` for duplicate `(activityId, coachId, startAt)`
  collisions on manual create/update; the design lists the unique index but not
  the error code, and returning `500` would hide a client conflict.
- `PATCH` accepts `location: null` / `zone: null` to clear those optional fields.
  The view omits cleared values. Time/zone edits always recompute `endAt` from
  the stored duration.

Open question defaults confirmed at apply: `@types/luxon` is pinned beside
`luxon`, and `coachId: null` participates in the unique tuple (one coach-less
occurrence per activity/slot). No default timezone env was added because the
design passes an IANA `timezone` on every create/generate request.

## Slice 2 — Issues Found

- The full suite initially failed under parallel workers because each test file
  boots its own `mongodb-memory-server` and the host ran low on disk. The runner
  now executes files sequentially (`fileParallelism: false`); this is test
  infrastructure only and does not change runtime behavior.

## Slice 2 — Risks

- **Review budget**: 1,608 changed lines (944 production/lockfile, 664 tests).
  The required coverage (DST, idempotency, 92/112-day bounds, capacity floor,
  RBAC, tenancy) dominates the slice. Generation (task 2.6) is the clean 2b split
  if the chain needs a smaller review unit.
- Cancellation is status-only by design; slice 3.7 must add the booking/waitlist
  cascade before the session cancel endpoint is complete.
- The unique tuple cannot be partially enforced: a cancelled occurrence blocks a
  new manual occurrence at the same activity/coach/instant. Reopening requires an
  explicit update, matching the "never revive" policy.
