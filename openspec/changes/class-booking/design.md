# Design: Class Booking Backend

## Technical Approach

Four tenant-scoped models behind layered modules (`routes → controller → service → model`). `bookedCount` changes only through one atomic reserve/release helper; recurrence is a pure `luxon` generator; waitlist promotion reuses the helper. Booking is capacity-only; entitlement and notification ports default to no-ops.

## Architecture Decisions

| Decision | Rejected | Choice / rationale |
|---|---|---|
| Template + occurrence | embedded schedule | Capacity/bookings anchor to a real session document. |
| Materialized weekly grid | RRULE at read | Deterministic atomic counters and per-occurrence cancellation. |
| Atomic `$inc` + `$expr` | count-then-insert; transaction | Single-doc atomicity, no replica set; failure leaks under-capacity only. |
| Instant FIFO promotion | offer/accept + TTL | Ratified policy; no scheduler. |
| `luxon` IANA zones | hand-rolled `Intl` | **Confirms spec**: gap shifts forward, overlap picks the earlier instant — Luxon defaults, covered by unit tests. |
| Capacity-only | consume credits | Passes out of scope; `EntitlementPort` no-op seam. |
| No-op `NotificationPort` | send now | Delivery is out of scope; failures never roll back promotion. |

## Data Models

Mongoose `timestamps: true`; all refs are `ObjectId` (tenant unenforced, matching `User`).

- **Activity** — `tenantId`; `name`; `description?`; `category: cross|cycle|other`; `durationMinutes` int ≥1; `defaultCapacity` int ≥1; `defaultCoachId?`; `location?`; `zone?`; `color?` `/^#[0-9A-F]{6}$/i`; `icon?`; `isActive` default `true`. Indexes: `{tenantId,isActive,category}`, `{tenantId,name}`.
- **ScheduledSession** (collection `sessions`) — `tenantId`, `activityId`, `coachId?` (default `null`), `startAt`/`endAt` UTC `Date`, `timezone` IANA, `capacity` int ≥1, `bookedCount` int default `0`, `location?`, `zone?`, `status: scheduled|cancelled` default `scheduled`, `cancelledAt?`, `cancellationReason?`, `source: manual|generated`, `generationKey?`. Indexes: `{tenantId,startAt}`, `{tenantId,status,startAt}`, `{tenantId,activityId,startAt}`, `{tenantId,coachId,startAt}`, **unique** `{tenantId,activityId,coachId,startAt}` (cancelled rows still occupy the slot).
- **Booking** — `tenantId`, `sessionId`, `userId`, `status: booked|cancelled|attended|no_show` default `booked`, `bookedAt`, `cancelledAt?`, `cancelledBy?: member|staff|session_cancelled`, `attendedAt?`. Indexes: **unique** `{sessionId,userId}`, `{tenantId,userId,status,createdAt:-1}`, `{tenantId,sessionId,status}`, `{tenantId,sessionId,status,userId}`.
- **WaitlistEntry** — `tenantId`, `sessionId`, `userId`, `status: waiting|promoted|cancelled|expired` default `waiting`, `joinedAt`, `promotedAt?`, `cancelledAt?`, `expiredAt?`. Indexes: `{tenantId,sessionId,status,joinedAt,_id}`, `{tenantId,userId,status,createdAt:-1}`, **unique** `{sessionId,userId}` with `partialFilterExpression:{status:'waiting'}`.

Session writes derive `endAt` from `startAt + duration` and store it. `PATCH` of time/zone recomputes `endAt` from the stored duration; lowering capacity uses `findOneAndUpdate({_id,tenantId,bookedCount:{$lte:capacity}}, …, {new:true})`, null → `404` or `409 CAPACITY_BELOW_BOOKED`.

## Recurrence Materialization

1. Validate active activity, same-tenant `coach` (`404 COACH_NOT_FOUND`), `IANAZone.isValidZone(timezone)`, inclusive span ≤112 days (`400 RANGE_TOO_LARGE`).
2. For each local date in `[from,to]` with ISO weekday ∈ `weekdays` and not in `exceptions`:
   ```ts
   const dt = DateTime.fromISO(`${date}T${startTime}`, { zone: timezone });
   const startAt = dt.toUTC().toJSDate();
   const endAt = dt.plus({ minutes: duration }).toUTC().toJSDate();
   ```
   Gap → forward by the gap; overlap → earlier offset. `endAt` is instant + duration (real elapsed), never local wall-clock.
3. `bulkWrite` unordered `updateOne({tenantId,activityId,coachId,startAt},{$setOnInsert:{...doc,source:'generated',generationKey}},{upsert:true})`. The unique index is authoritative; concurrent `E11000` is skipped. `created = upsertedCount`, `skipped = attempted - created`, `sessions` = matching rows sorted by `startAt`. Cancelled rows are skipped, never revived.
4. **Regeneration is additive.** Changed rules create new `startAt` keys; old occurrences keep bookings and must be cancelled via `DELETE /sessions/:id`. No silent deletion.

## Concurrency

```ts
ScheduledSessionModel.findOneAndUpdate(
  { _id: sessionId, tenantId, status: 'scheduled', startAt: { $gt: now },
    $expr: { $lt: ['$bookedCount', '$capacity'] } },
  { $inc: { bookedCount: 1 } }, { new: true },
);
```

Null → reload and map to `SESSION_FULL`, `SESSION_STARTED`, or `SESSION_CANCELLED`. **Oversell proof**: predicate and `$inc` are one atomic document update, so each success raises `bookedCount`; at most `capacity` can succeed and the count is bounded by `capacity`. `releaseSeat` uses `{_id,tenantId,bookedCount:{$gt:0}}` with `$inc:-1`; guarded, never negative. Create order: preload/validate → duplicate precheck → reserve → upsert/reactivate (`cancelled → booked`) → **post-insert session re-read**; if no longer `scheduled`, cancel the booking, release, return `SESSION_CANCELLED`. Duplicate key/failure → release + `ALREADY_BOOKED`/rethrow. A crash between reserve and insert leaks a seat (under-capacity, never oversell).

Cancel: atomic `booked → cancelled` flip → guarded release → promote only if `scheduled`. Member cancellation requires `startAt > now` (`SESSION_STARTED`); `reception`/`admin` may cancel any `booked` row. Session cancel sets `cancelled` and `bookedCount:0` first, then `updateMany` bookings → `cancelled/session_cancelled` and waiting entries → `expired`; the post-insert re-read covers the race window (the release guard no-ops at 0).

## Waitlist

Join requires `scheduled`, `startAt > now`, full, and no active booking; otherwise `SESSION_AVAILABLE`, `ALREADY_WAITLISTED`, `ALREADY_BOOKED`, `SESSION_STARTED`, or `SESSION_CANCELLED`. Position = count of preceding `waiting` rows by `(joinedAt,_id)` + 1. Leave flips `waiting → cancelled`; no promotion.

Promotion loop (≤10): atomically claim `{tenantId,sessionId,status:'waiting'}` sorted `{joinedAt:1,_id:1}` → `promoted`/`promotedAt`. If the user already has an active booking → `expired`, continue. Else `reserveSeat`; failure → `expired`, continue. Else upsert/reactivate their booking; duplicate key → release, `expired`, continue. Success leaves the entry `promoted` with its booking, then calls the port in `try/catch` (log only). `promotion.ts` depends on `capacity.ts`/`booking-core.ts`, never on `booking.service.ts`, so the booking→promotion call has no cycle.

```ts
interface NotificationPort { waitlistPromoted(p:{tenantId:string;sessionId:string;userId:string;bookingId:string}):Promise<void> }
interface EntitlementPort { assertCanBook(...a:unknown[]):Promise<void>; consume(...a:unknown[]):Promise<void>; refund(...a:unknown[]):Promise<void> }
```

No-op defaults are injected by the service factory.

## Endpoints

All under the single `/api` router; every route uses `authenticate, requireTenant`. Declare `/sessions/generate` before `/sessions/:id`.

| Method & path | Role gate |
|---|---|
| `GET /activities`, `GET /activities/:id` | any authenticated; `includeInactive` honored only for staff |
| `POST /activities`, `PATCH /activities/:id`, `DELETE /activities/:id` | `admin` |
| `GET /sessions`, `GET /sessions/:id` | any authenticated |
| `POST /sessions`, `POST /sessions/generate`, `PATCH /sessions/:id`, `DELETE /sessions/:id` | `admin`, `reception` |
| `GET /sessions/:id/bookings`, `GET /sessions/:id/waitlist` | `reception`, `coach`, `admin` |
| `POST /sessions/:sessionId/bookings`, `POST /sessions/:sessionId/waitlist` | any authenticated; actor = `context.actorId` |
| `GET /bookings/me`, `GET /waitlist/me` | any authenticated, self-scoped |
| `DELETE /bookings/:id`, `DELETE /waitlist/:id` | owner (enforced in service) or `reception`/`admin`; `coach` cannot cancel |
| `PATCH /sessions/:sessionId/bookings/:bookingId/attendance` | `reception`, `coach`, `admin` |

Responses: `{activity}`, `{activities}`, `{session}`, `{sessions}` with `availableSpots`, `{booking}`, `{bookings}`, `{waitlistEntry,position}`, `{waitlist}`, `{created,skipped,sessions}`. IDs/dates are strings/ISO-8601. `GET /sessions` requires inclusive `from`/`to`, rejects spans >92 days, sorts `startAt`, filters `activityId`/`coachId`, excludes cancelled unless `includeCancelled=true`. `GET /bookings/me` is self-scoped, newest first, filterable by `status`/`from`/`to`.

**Errors**: `400 VALIDATION_ERROR|RANGE_TOO_LARGE`; `401 AUTH_*`; `403 FORBIDDEN|TENANT_REQUIRED|CSRF_INVALID`; `404 ACTIVITY_NOT_FOUND|SESSION_NOT_FOUND|BOOKING_NOT_FOUND|WAITLIST_ENTRY_NOT_FOUND|COACH_NOT_FOUND` (cross-tenant uses the resource-specific 404); `409 SESSION_FULL|ALREADY_BOOKED|ALREADY_WAITLISTED|SESSION_AVAILABLE|SESSION_STARTED|SESSION_NOT_STARTED|SESSION_CANCELLED|CAPACITY_BELOW_BOOKED|ACTIVITY_INACTIVE|BOOKING_NOT_BOOKED`. Same-tenant ownership violation is `403`.

## RBAC + Tenant Wiring

`router.use(authenticate, requireTenant)`; per-route `requireRole(...)` and `validate({params,query,body})` run before controllers. Services take `tenantId`/`actorId` from `req.context` only; `userId` is never read from the body. Member cancel loads `{_id,tenantId}`: missing → 404, other owner → 403; staff filters `{_id,tenantId}`. `super_admin` satisfies role gates but not `requireTenant`.

## Testing Strategy

| Layer | Cases | Approach |
|---|---|---|
| Unit | indexes; recurrence DST; reserve/release | Extend `tests/unit/models.test.ts`; assert `America/New_York` `2027-03-14T02:30 → 07:30Z`, `2027-11-07T01:30 → 05:30Z`. |
| Integration | activity CRUD/RBAC/tenancy; agenda bounds/cancel/capacity; idempotent generation + exceptions; **20 concurrent bookings vs capacity 5** (exactly 5 × 201, 15 × 409, `bookedCount === 5`); concurrent cancels promote once; non-bookable waiter skipped; cascade; notification throw; attendance timing; cross-tenant 404; spoofed `x-tenant-id` | Vitest + Supertest + `mongodb-memory-server`; `buildApp({verifier})`; `await Model.init()` before uniqueness/concurrency. |
| Helper | sessions for 20 members | `tests/helpers/session.ts` signs `dg_access` via `createTokenService` and `csrf_token` via `createCsrfToken`; sets `Origin` + `X-CSRF-Token`. |

## File Changes

Paths are relative to `delta-gim-backend/`.

| Files | Action |
|---|---|
| `src/models/{activity,scheduled-session,booking,waitlist-entry}.ts` | Create |
| `src/modules/activities/*`, `src/modules/sessions/*` (+`recurrence.ts`) | Create |
| `src/modules/bookings/*` (+`capacity.ts`,`booking-core.ts`,`ports.ts`), `src/modules/waitlist/*` (+`promotion.ts`) | Create |
| `src/app.ts` (mount four routers once); `package.json`/lockfile (`luxon`, `@types/luxon`) | Modify |
| `tests/unit/*`, `tests/integration/*` | Create |

## PR Chain Map (800 lines/slice, force-chained, stacked)

| Slice | Start → finish | Verification | Rollback |
|---|---|---|---|
| 1. Activities | Main → model, module, tests | CRUD, RBAC, inactive visibility, cross-tenant 404; `npm test`, `typecheck`, `lint` | Revert mount/files; drop `activities`. |
| 2. Sessions + recurrence | Slice 1 → `ScheduledSession`, `luxon`, module, recurrence | One-off defaults, 92/112-day guards, idempotent re-run, DST, capacity floor | Revert slice; drop `sessions`. |
| 3. Bookings + waitlist | Slice 2 → two models, capacity helper, ports, modules, promotion | Oversell, reactivation, promotion, cascade, notification, attendance | Revert slice; drop `bookings`, `waitlistentries`. |

If slice 2 exceeds 800 lines, split generation into slice 2b; keep each slice standalone and stacked. No remote: branches stay local; the final slice targets main.

## Reconciliation for Archive

The proposal aliases (`class-catalog`, `class-scheduling`, `class-booking`) differ from the SPEC capabilities (`activity-catalog`, `session-scheduling`, `booking-and-waitlist`, `backend-runtime`). This design uses the SPEC names; archive MUST merge into those domains and MUST NOT create `class-*` domains.

## Migration / Rollout

No migration. New collections; `autoIndex` covers dev/test, production runs `syncIndexes()` once. Routers mount additively; rollback is a reverse slice revert plus dropping collections.

## Open Questions

- [ ] Confirm `@types/luxon` with the pinned `luxon` version (Luxon ships no types).
- [ ] `coachId` stays optional; `null` participates in the unique key, so one coach-less occurrence per activity/slot. Confirm.
- [ ] `GET /sessions/:id/bookings` excludes cancelled rows; confirm rosters need no cancellation history.
