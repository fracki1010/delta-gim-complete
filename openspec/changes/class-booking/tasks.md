# Tasks: Class Booking Backend

Paths under `delta-gim-backend/`.

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Per slice (changed lines) | S1 ~350–450 · S2 ~550–700 · S3 ~700–800 |
| 400-line budget risk | High |
| Chained PRs recommended | Yes |
| Delivery strategy | force-chained |
| Chain strategy | stacked-to-main |

Decision needed before apply: No
Chained PRs recommended: Yes
Chain strategy: stacked-to-main
400-line budget risk: High

Strict TDD **off**; tests additive per slice. Capacity-only — no passes/credits.

## Slice 1 — Activities (PR 1, base `main`)

`main` → `/api/activities` mounted. Verify `npm test`, `typecheck`, `lint`; CRUD/RBAC/tenancy. Rollback: revert + drop `activities`.

- [x] 1.1 `src/models/activity.ts`: fields, `timestamps`, `{tenantId,isActive,category}` + `{tenantId,name}` indexes.
- [x] 1.2 `activity.schemas.ts`: zod enums, ints ≥1, `#RRGGBB`.
- [x] 1.3 `activity.service.ts`: tenant CRUD, staff-only `includeInactive`, soft delete, same-tenant coach else `404 COACH_NOT_FOUND`.
- [x] 1.4 `activity.controller.ts` + `activity.routes.ts`: auth, tenant, `admin` writes, `validate`; mount in `src/app.ts`.
- [x] 1.5 `tests/helpers/session.ts` (signed token + CSRF); activity index unit test.
- [x] 1.6 `tests/integration/activities.test.ts`: CRUD, `403`, spoofed header, cross-tenant `404`.

## Slice 2 — Sessions + Recurrence (PR 2, base PR 1; split 2b if >800)

PR 1 → session CRUD, agenda, generation green. Verify defaults, 92/112-day guards, re-run `created:0`, DST, capacity floor. Rollback: revert + drop `sessions`.

- [x] 2.1 Add `luxon` + pinned `@types/luxon` devDep.
- [x] 2.2 `src/models/scheduled-session.ts`: collection `sessions`, `coachId:null`, all indexes incl. unique `{tenantId,activityId,coachId,startAt}`.
- [x] 2.3 `recurrence.ts`: weekdays, exceptions, 112-day cap, Luxon zone→UTC, gap-forward/overlap-earlier.
- [x] 2.4 `sessions.schemas.ts` + `sessions.service.ts`: defaults, same-tenant coach check, stored `endAt`, 92-day agenda + `availableSpots`, capacity floor `409 CAPACITY_BELOW_BOOKED`, delete sets `cancelled` (cascade 3.7).
- [x] 2.5 `sessions.controller.ts` + `sessions.routes.ts`; auth+verified-tenant; `/generate` before `/:id`; `admin|reception`; mount in `src/app.ts`.
- [x] 2.6 Generation `bulkWrite` `$setOnInsert` on the unique tuple; `created`/`skipped`; no revivals.
- [x] 2.7 `tests/unit/recurrence.test.ts` (DST) + `tests/integration/sessions.test.ts` (bounds, idempotency, floor, tenancy).

## Slice 3 — Bookings + Waitlist (PR 3, base PR 2; final → `main`)

PR 2 → atomic booking, promotion, roster, attendance, cascade green. Verify 20-vs-5 concurrency, reactivation, promotion once, skip, notification throw. Rollback: revert + cascade hunk, drop both collections.

- [x] 3.1 `booking.ts` + `waitlist-entry.ts`: unique `{sessionId,userId}`; partial unique on `waiting`.
- [x] 3.2 `capacity.ts`: atomic `reserveSeat` (`$inc`+`$expr` guards) + guarded `releaseSeat`.
- [x] 3.3 `ports.ts` no-ops (no passes/credits) + `booking-core.ts` upsert/reactivate.
- [x] 3.4 `bookings.service.ts`: precheck → reserve → upsert → post-insert re-read; `409` mapping; self-scoped list.
- [x] 3.5 `waitlist.service.ts` + `promotion.ts`: join/leave, position, 10-attempt FIFO, `expired`, port `try/catch`.
- [x] 3.6 Booking/waitlist controllers + routes; auth+tenant; rosters `reception|coach|admin`; owner/staff cancel; attendance `PATCH` (`reception|coach|admin`); mount both in `src/app.ts`.
- [x] 3.7 Session cascade in `sessions.service.ts`: zero count, cancel bookings, expire waiters.
- [x] 3.8 `tests/integration/{bookings,concurrency,waitlist}.test.ts`: 20/5, promotion, cascade, attendance, tenancy.

## Open Question Defaults (flag at apply)

- [x] 4.1 `@types/luxon`: pinned devDep beside `luxon`; confirm major in 2.1.
- [ ] 4.2 `coachId:null` in unique key: accepted — one coach-less occurrence per `(tenantId,activityId,startAt)`.
- [ ] 4.3 Cancelled roster rows excluded from `GET /sessions/:id/bookings`; no v1 history param.
