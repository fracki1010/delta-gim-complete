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

## Completed Tasks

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

## Files Changed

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

## Verification Evidence

| Check | Command | Result |
|-------|---------|--------|
| Backend tests | `npm test` (`delta-gim-backend/`) | 12 files / 104 tests passed |
| Typecheck | `npm run typecheck` | Clean |
| Lint | `npm run lint` | Clean |

## Deviations from Design

None in behavior. The zod schema lives next to the module
(`src/modules/activities/activity.schemas.ts`) following the existing
`modules/invitations/invitation.schemas.ts` pattern, while the model lives in
`src/models/activity.ts` as designed.

## Issues Found

None.

## Risks

- **Review budget**: the slice is ~730 changed lines because the required
  integration coverage (visibility, spoofed header, cross-tenant, RBAC, coach
  validation) adds ~300 lines. Functionality is contained to the activity
  catalog, so the slice stays independently reviewable.
- `includeInactive` is resolved in the controller from token roles (services
  never read `req`); members receive only active templates even when the query
  asks otherwise.
