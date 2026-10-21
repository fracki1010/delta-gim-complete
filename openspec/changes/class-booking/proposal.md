# Proposal: Class Booking Backend

## Intent

Staff publish timetables manually and members cannot reserve spots. This change adds the backend for activities, sessions, capacity-safe bookings, and a FIFO waitlist.

## Scope

### In Scope
- Activity CRUD (admin), member read, soft delete.
- Session CRUD, date-range agenda, weekly materialization over a capped horizon.
- Booking create/cancel/list, roster, attendance.
- Waitlist join/leave plus atomic FIFO auto-promotion.
- Atomic capacity guard, indexes, RBAC, zod validation, concurrency tests, `luxon` for DST.

### Out of Scope
- Frontend booking UI; passes/credits; payments; notification delivery (no-op port); analytics; `Tenant` model.

## Capabilities

### New
- `class-catalog`: Activity lifecycle and member catalog reads.
- `class-scheduling`: session lifecycle, agenda, weekly materialization.
- `class-booking`: booking lifecycle, capacity, roster, attendance, waitlist promotion.

### Modified
- `backend-runtime`: feature composition mounts the new routers.

## Approach

`Activity` templates plus concrete `ScheduledSession` occurrences (`sessions` collection) with capacity and `bookedCount`. A staff-defined weekly grid is materialized for a capped horizon with a dedupe key, so reruns are idempotent. Booking reserves capacity with one atomic `findOneAndUpdate` (`$inc` + `$expr` guard); failures compensate. Cancellation flips the booking, decrements the counter, atomically claims the earliest waiter, and reserves capacity before booking it. One row per `(sessionId, userId)`, reactivated on re-book. Layering: routes → controller → service → model, zod at the edge, `AppError`, `.lean()` reads.

Delivery: force-chained, stacked-to-main, 800-line budget; ~1,500–2,000 lines → 3+ slices: catalog core, recurrence, bookings + waitlist.

## Affected Areas

Paths: `delta-gim-backend/`.

| Area | Impact | Description |
|------|--------|-------------|
| `src/models/{activity,scheduled-session,booking,waitlist-entry}.ts` | New | Schemas, enums, indexes |
| `src/modules/{activities,sessions,bookings,waitlist}/` | New | routes, controller, service, schemas |
| `src/app.ts` | Modified | Mount routers |
| `tests/` | New | CRUD, RBAC, tenancy, DST, concurrency |
| `package.json` | Modified | Add `luxon` |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| `bookedCount` drift | Med | One reserve/release helper; concurrency tests |
| Two-write compensation | Med | Compensating `$inc`; under-capacity, never oversell |
| Cancel vs in-flight booking race | Med | Post-insert status re-check |
| DST generation errors | Med | `luxon` with IANA zone; boundary test |
| Over review budget | High | Stacked slices |

## Rollback Plan

Revert slices in reverse; all collections are new, so dropping them is safe. No migration needed.

## Dependencies

- `luxon`; existing middleware, `AppError`, `lib/db.ts`; same-tenant `coach` for `coachId`.

## Success Criteria

- [ ] 20 concurrent bookings on capacity 5 yield exactly 5 and `bookedCount === 5`.
- [ ] Cancellation promotes the earliest waiter exactly once.
- [ ] Re-running weekly generation creates zero duplicates.
- [ ] Cross-tenant is `404`, wrong role is `403`; tests and build pass.
