# Exploration: Class Booking Backend (Activities, Sessions, Bookings, Waitlist)

- **Change**: `class-booking`
- **Artifact store**: `openspec`
- **Scope**: backend API only (`delta-gim-backend/`). Frontend booking UI is a later change.
- **Language**: English (per project contract).

## Current State

Verified by reading the code in this session.

- **App composition**: `src/app.ts` builds a single feature `Router` mounted once under `API_BASE_PATH` (default `/api`). Pipeline: `requestLogger → cors → cookieParser → json → requestContext → csrf → /api router → /health → /ready → notFound → errorHandler`.
- **Identity**: `authenticate` verifies the `dg_access` httpOnly cookie and populates `req.context = { tenantId, actorId, role, roles, authenticated }` exclusively from token claims. `requireRole(...)` gates by role (`super_admin` satisfies any gate); `requireTenant` rejects tenantless actors with `403 TENANT_REQUIRED`.
- **Input**: `validate({ params, query, body })` parses with zod into `req.validated` (and replaces `req.body`); invalid input is `400 VALIDATION_ERROR`.
- **Errors**: services throw `AppError(status, code, message, details?)`; the central handler emits `{ error: { code, message, details? } }`. Existing statuses in use: `400`, `401`, `403`, `404`, `409`.
- **Models**: Mongoose schemas with explicit indexes, `timestamps: true`, `ObjectId` refs, and a `toXView` mapper in each module's `schemas.ts`. There is **no `Tenant` model**; `tenantId` is an unenforced `ObjectId` ref (`User`, `Invitation`).
- **Tests**: Vitest + Supertest + `mongodb-memory-server`; `buildApp({ verifier })` is the injection seam; `tests/setup.ts` seeds env. Model/index tests live in `tests/unit/models.test.ts`. No integration test uses transactions.
- **Absent**: no Activity, ScheduledSession, Booking, Waitlist, Pass, queue/scheduler, or notification code exists. There is no background worker and no email/WhatsApp sender.

## Affected Areas

- `delta-gim-backend/src/app.ts` — mount the new routers on the single `/api` router.
- `delta-gim-backend/src/models/activity.ts` — **new**.
- `delta-gim-backend/src/models/scheduled-session.ts` — **new**.
- `delta-gim-backend/src/models/booking.ts` — **new**.
- `delta-gim-backend/src/models/waitlist-entry.ts` — **new**.
- `delta-gim-backend/src/modules/activities/` — **new** (`routes`, `controller`, `service`, `schemas`).
- `delta-gim-backend/src/modules/sessions/` — **new** (includes recurrence generation).
- `delta-gim-backend/src/modules/bookings/` — **new** (includes waitlist promotion).
- `delta-gim-backend/src/modules/waitlist/` — **new** (or folded into bookings; see scope split).
- `delta-gim-backend/src/config/env.ts` — optional `GYM_DEFAULT_TIMEZONE` if we do not put timezone on the request/session; prefer per-session timezone to avoid env churn.
- `delta-gim-backend/tests/{unit,integration}/` — **new** suites.
- `openspec/specs/` — new `class-catalog` and `class-booking` domains after archive.
- Reused unchanged: `middleware/{authenticate,require-role,require-tenant,validate,error-handler}.ts`, `errors/app-error.ts`, `lib/db.ts`.

## Investigation & Decisions

### 1. Activities vs Scheduled Sessions — separate collections

**Recommendation: two collections.** `Activity` is the reusable catalog template; `ScheduledSession` is one occurrence at a concrete date/time.

| Approach | Pros | Cons | Complexity |
|---|---|---|---|
| Single collection with embedded schedule | One model | Mixed concerns; capacity/booking counters on catalog docs; edits affect all occurrences | Low–Med |
| Two collections (**recommended**) | Clean CRUD; capacity is per occurrence; sessions query efficiently by date; activity edits propagate | Requires populate/join for display | Low |
| Three (Activity + RecurrenceRule + Session) | Explicit recurrence records | Extra model and lifecycle for little gain | Med |

**Activity fields** (tenant-scoped):
`tenantId`, `name`, `description?`, `category` (`cross | cycle | other`), `durationMinutes` (int, ≥1), `defaultCapacity` (int, ≥1), `defaultCoachId?` (User ref), `location?` (free text), `zone?` (optional area/room label), `color?` (`#RRGGBB`), `icon?` (Material Symbols name), `isActive` (default `true`), `timestamps`.
- `isActive` is a **soft delete**: sessions reference the activity, so hard deletes must be rejected with `409 ACTIVITY_IN_USE`. Deactivation hides it from member lists but preserves history.
- `category` is a closed enum per the ratified product constraint. Adding a category later is a code change (acceptable).

**ScheduledSession fields**:
`tenantId`, `activityId`, `coachId?`, `startAt` (UTC `Date`), `endAt` (UTC `Date`), `timezone` (IANA, e.g. `America/Argentina/Buenos_Aires`), `capacity` (int ≥1), `bookedCount` (denormalized int, default `0`), `location?` (overrides activity), `status` (`scheduled | cancelled`), `cancelledAt?`, `cancellationReason?`, `source` (`manual | generated`), `generationKey?` (dedupe key), `timestamps`.
- **No full snapshot of activity display fields.** Reads populate the activity. Catalog edits (rename/recolor) intentionally propagate to future and past session listings. If immutable history is later required, snapshot fields can be added additively.
- Model name `ScheduledSession`, collection explicitly set to `sessions` to avoid confusion with Mongoose sessions.
- `endAt` is derived from `startAt + durationMinutes` at write time and stored (not computed at read) so date-range queries and overlaps are index-friendly.
- `coachId` SHOULD reference a `User` with the `coach` role in the same tenant; the service validates this when provided.

**Alternative rejected**: embedding activity display fields in every session duplicates data and creates drift; populating is cheap at gym scale.

### 2. Recurrence vs individual sessions — generate and materialize

| Approach | Pros | Cons | Complexity |
|---|---|---|---|
| Individual sessions only | Simplest; precise control | Staff must create dozens of sessions; error-prone | Low |
| Recurring rule + materialize occurrences (**recommended**) | Matches a weekly gym timetable; each occurrence stays independently editable/cancellable; capacity/atomic counters work per document | Generation job/endpoint; dedupe needed; horizon management | Low–Med |
| Store RRULE and expand at read | No stored duplicates | Every read must expand; capacity/bookings cannot anchor to a document; hard cancellation/exceptions | High |

**Recommendation: materialize.** Add `POST /api/sessions/generate` that accepts a weekly rule and creates concrete `ScheduledSession` docs over a bounded horizon. Also keep `POST /api/sessions` for one-offs.

Proposed request:

```json
{
  "activityId": "<id>",
  "coachId": "<id>",
  "weekdays": [1, 3, 5],
  "startTime": "18:00",
  "durationMinutes": 60,
  "capacity": 20,
  "location": "Sala 2",
  "timezone": "America/Argentina/Buenos_Aires",
  "from": "2026-11-02",
  "to": "2026-12-31",
  "exceptions": ["2026-12-25"]
}
```

- `weekdays` uses ISO weekday numbers (`1=Mon … 7=Sun`); `from`/`to` are local calendar dates in `timezone`.
- Horizon cap (e.g. 16 weeks per call) prevents accidental mass generation.
- **Idempotency/dedupe**: unique index on the occurrence key (see Section 8 for the `coachId` decision) plus `generationKey = activityId + coachId + startAt.toISOString()`. Re-running the same rule skips existing rows and returns `{ created, skipped, sessions }`.
- **DST correctness**: store UTC `startAt`; carry the IANA `timezone`. Local-time → UTC conversion must be DST-aware. Design must pick one small date library (`luxon` or `date-fns-tz`) rather than hand-rolling `Intl` offset math. This is a design-phase decision and a new dependency; flag it explicitly.
- Exceptions are dates to skip (holidays). Deleting/cancelling one generated occurrence is a normal `DELETE /sessions/:id`.

**Recommendation**: treat generation as a convenience over individual creation, not a separate domain. It is the only piece that needs timezone/DST care.

### 3. Pass consumption — defer to a separate change

**Recommendation: booking is capacity-only in this change.** Do not check, decrement, refund, or model passes.

Reasons:
- Pass/credit semantics (pack vs plan, credit count, validity window, expiry, freeze, refund on cancellation) are product decisions not yet ratified beyond "granted at reception and expire".
- Consuming a pass makes booking a **two-document write** (`Pass` + `Booking` + `Session`), demanding a transaction or compensated writes. That would dominate this change's risk budget and test matrix.
- The ratified rules include "no cancellation window, no penalty", but do not say whether cancellation refunds a credit. That ambiguity must be resolved in the passes change.

**Seam for the future**: `createBookingService({ entitlements })` with an `EntitlementPort` interface (`assertCanBook`, `consume`, `refund`) defaulting to a no-op. When passes land, the port can wrap the reservation in a Mongo transaction. No `passId` field is stored on `Booking` now (additive later if needed).

**Flag**: create a follow-up change `passes-and-credits` (model, reception grant, expiry, consumption/refund) after this one.

### 4. Booking model + invariants

Fields: `tenantId`, `sessionId`, `userId`, `status` (`booked | cancelled | attended | no_show`), `bookedAt`, `cancelledAt?`, `cancelledBy?` (`member | staff | session_cancelled`), `attendedAt?`, `timestamps`.

Recommended invariants:

1. **One booking row per `(session, user)`** — unique index `{ sessionId: 1, userId: 1 }`. Cancellation sets `status: 'cancelled'`; re-booking **reactivates the same row** (`status: 'booked'`, new `bookedAt`) instead of inserting a second row. This keeps uniqueness simple and preserves a single history slot. (If full booking history is needed later, an append-only event collection can be added.)
2. **Capacity** — a booking can be created only if the session is `scheduled`, `startAt > now`, and `bookedCount < capacity`. Enforced atomically (Section 7).
3. **Duplicate booking** — if the row is already `booked`, return `409 ALREADY_BOOKED`; if `attended | no_show`, also `409` (the occurrence is over).
4. **Cancellation** — allowed by the owning member while `status: 'booked'` and `startAt > now`; staff (`reception`, `coach`, `admin`) may cancel on behalf. No penalty and no window (ratified). After start, member cancellation is `409 SESSION_STARTED`; staff use attendance marking.
5. **Attendance** — `PATCH /sessions/:sessionId/bookings/:bookingId/attendance` by `reception | coach | admin`, sets `attended` or `no_show` after the session starts. Enum values exist from day one so reports do not need a migration.
6. **Session cancellation cascade** — cancelling a session sets `status: 'cancelled'`, marks all `booked` rows `cancelled` with `cancelledBy: 'session_cancelled'`, expires waiting entries, and zeroes `bookedCount`. No refunds exist because passes are deferred. Concurrency edge: a booking that reserved capacity immediately before cancellation may still insert; mitigate by re-checking session status after insert and cancelling that booking in a follow-up sweep, or by wrapping cancel in a transaction (see Section 7 tradeoffs).
7. **Tenant isolation** — every query filters `tenantId`; cross-tenant ids return `404` per the access-control spec.
8. **Member identity** — the booking `userId` always comes from `req.context.actorId`, never from the body.

### 5. Waitlist model + auto-promotion

Fields: `tenantId`, `sessionId`, `userId`, `status` (`waiting | promoted | cancelled | expired`), `joinedAt`, `promotedAt?`, `cancelledAt?`, `expiredAt?`, `timestamps`.

- **Ordering: FIFO** by `joinedAt` with `_id` as the deterministic tiebreaker. Do **not** store a mutable `position` counter (O(n) reshuffles on every leave/expire). Compute the position for display by counting earlier `waiting` rows, or sort the returned list.
- **Join rules**: only when the session is full (`bookedCount >= capacity`), the session is `scheduled` and not started, and the actor has no active booking and no active waitlist row. If a slot is available, return `409 SESSION_AVAILABLE` and direct the member to book.
- **Uniqueness**: partial unique index `{ sessionId, userId }` with `partialFilterExpression: { status: 'waiting' }` (and `promoted` treated as terminal). A user who cancels may rejoin later (new row or reactivation; recommend new row for a clean audit trail, enabled by the partial index).
- **Leave**: owner (or staff) sets `status: 'cancelled'`; no promotion is triggered because no capacity was freed.
- **Auto-promotion on cancellation (ratified: freed slots auto-promote)**:
  1. The cancelling transaction already decremented `bookedCount` for the session.
  2. Atomically claim the earliest waiter: `findOneAndUpdate({ tenantId, sessionId, status: 'waiting' }, { $set: { status: 'promoted', promotedAt: now } }, { sort: { joinedAt: 1, _id: 1 }, new: true })`.
  3. Reserve capacity for the winner with the same atomic conditional `$inc` used for normal booking; then create/reactivate the winner's booking.
  4. If the winner cannot be booked (already has a booking from a race, session now cancelled, capacity taken), mark the entry `expired` and loop to the next waiter (bounded, e.g. 10 attempts).
  5. Emit a `waitlist.promoted` notification event through a port (Section 5 seam).
- **No-response behavior**: **recommend instant auto-conversion**, not an offer/accept window. There is no cancellation window and no no-show penalty, so a "you have X minutes to confirm" flow adds a timers/scheduler dependency for no product requirement. If an acceptance window is added later, introduce `status: 'offered'` with a TTL index and a scheduler; that is a separate change.
- **Notification seam**: define `NotificationPort { waitlistPromoted(payload): Promise<void> }` with a no-op implementation injected into the booking service factory. A later notifications change replaces it with email/WhatsApp (possibly via an outbox collection). No sending in this change. Failures in the port MUST NOT roll back the promotion (log and continue).
- **Idempotency under concurrent cancels**: the atomic `findOneAndUpdate` claim guarantees two concurrent cancellations cannot promote the same waiter. Capacity reservation before booking creation preserves the no-oversell invariant.

### 6. Endpoints

All paths are relative to the configured API base path (default `/api`). Every tenant-scoped route uses `authenticate` + `requireTenant`; role gates are listed. `super_admin` satisfies role gates but still needs a tenant where the route is tenant-scoped.

#### Activities

| Method | Path | Roles | Notes |
|---|---|---|---|
| `GET` | `/activities?includeInactive=` | any authenticated + tenant | Members see `isActive: true` only; staff may pass `includeInactive=true`. |
| `GET` | `/activities/:id` | any authenticated + tenant | `404` cross-tenant/unknown. |
| `POST` | `/activities` | `admin` | `201 { activity }`. |
| `PATCH` | `/activities/:id` | `admin` | Partial update; `isActive` toggles soft delete. |
| `DELETE` | `/activities/:id` | `admin` | Soft delete; `409 ACTIVITY_IN_USE` if referenced (or simply set `isActive:false`). |

#### Scheduled sessions

| Method | Path | Roles | Notes |
|---|---|---|---|
| `GET` | `/sessions?from=&to=&activityId=&coachId=&includeCancelled=` | any authenticated + tenant | `from`/`to` required ISO dates/instants; max range 92 days; sorted by `startAt`. Returns capacity and availability (`capacity - bookedCount`). |
| `GET` | `/sessions/:id` | any authenticated + tenant | Includes activity summary and availability. |
| `POST` | `/sessions` | `admin`, `reception` | One-off session. Validates activity/coach in the same tenant. |
| `POST` | `/sessions/generate` | `admin`, `reception` | Weekly rule → materialized sessions; idempotent. |
| `PATCH` | `/sessions/:id` | `admin`, `reception` | Time, coach, location, capacity. `409 CAPACITY_BELOW_BOOKED` if lowering below `bookedCount`. |
| `DELETE` | `/sessions/:id` | `admin`, `reception` | Cancels the session and cascades to bookings/waitlist. |
| `GET` | `/sessions/:id/bookings` | `reception`, `coach`, `admin` | Roster with member identity. |
| `GET` | `/sessions/:id/waitlist` | `reception`, `coach`, `admin` | FIFO order with positions. |

#### Bookings

| Method | Path | Roles | Notes |
|---|---|---|---|
| `POST` | `/sessions/:sessionId/bookings` | any authenticated + tenant | Books for `req.context.actorId`. `201 { booking }`; `409 SESSION_FULL / ALREADY_BOOKED / SESSION_STARTED`. |
| `DELETE` | `/bookings/:id` | owner (`member`-capable actor) or `reception`/`admin` | Cancels; triggers waitlist promotion. `204`. |
| `GET` | `/bookings/me?status=&from=&to=` | any authenticated + tenant | Own bookings, newest first. |
| `PATCH` | `/sessions/:sessionId/bookings/:bookingId/attendance` | `reception`, `coach`, `admin` | `{ status: "attended" \| "no_show" }` after start. |
| `GET` | `/bookings/:id` | owner or staff | Optional; useful for the frontend detail view. |

#### Waitlist

| Method | Path | Roles | Notes |
|---|---|---|---|
| `POST` | `/sessions/:sessionId/waitlist` | any authenticated + tenant | Join FIFO. `201 { waitlistEntry, position }`; `409 SESSION_AVAILABLE / ALREADY_WAITLISTED / ALREADY_BOOKED`. |
| `DELETE` | `/waitlist/:id` | owner or `reception`/`admin` | Leave. `204`. |
| `GET` | `/waitlist/me` | any authenticated + tenant | Own entries. |

**Response convention**: follow the existing modules — top-level keys (`{ activities }`, `{ sessions }`, `{ booking }`, `{ bookings }`, `{ waitlist }`), camelCase strings for ids/dates, ISO-8601 `startAt`/`endAt`.

**Error codes to standardize**: `ACTIVITY_NOT_FOUND`, `ACTIVITY_IN_USE`, `SESSION_NOT_FOUND`, `SESSION_FULL`, `SESSION_STARTED`, `SESSION_CANCELLED`, `ALREADY_BOOKED`, `BOOKING_NOT_FOUND`, `CAPACITY_BELOW_BOOKED`, `ALREADY_WAITLISTED`, `SESSION_AVAILABLE`, `WAITLIST_ENTRY_NOT_FOUND`.

### 7. Concurrency — the critical correctness issue

**Recommendation: atomic conditional update on the session's denormalized `bookedCount`.**

| Approach | Pros | Cons | Verdict |
|---|---|---|---|
| Count bookings then insert | Simple code | Read-then-write race → oversell | Reject |
| Unique index only | Prevents duplicate user bookings | Does not enforce capacity | Insufficient |
| Mongo transaction (count + insert) | Strongest consistency | Needs a replica set; `mongodb-memory-server` needs replSet setup; heavier | Not first |
| **Atomic `findOneAndUpdate` + `$inc` on `bookedCount`** | Single-document atomicity; no replica set; fast; testable | Needs a compensation path on the second write; `bookedCount` must be kept consistent | **Recommended** |

**Create booking sequence**:

1. Load/validate the session (`tenantId`, `status: 'scheduled'`, `startAt > now`) to choose the right error.
2. Atomically reserve capacity:

```js
const reserved = await ScheduledSessionModel.findOneAndUpdate(
  {
    _id: sessionId,
    tenantId,
    status: 'scheduled',
    startAt: { $gt: now },
    $expr: { $lt: ['$bookedCount', '$capacity'] },
  },
  { $inc: { bookedCount: 1 } },
  { new: true },
);
if (!reserved) throw new AppError(409, 'SESSION_FULL', 'Session is full');
```

3. Create the booking (or reactivate a `cancelled` row) under the unique index `{ sessionId, userId }`.
4. On duplicate-key `E11000`: decrement (`$inc: { bookedCount: -1 }`) and return `409 ALREADY_BOOKED`.
5. On any other failure after reservation: best-effort `$inc: -1`, then rethrow.

**Failure-window tradeoff**: if the process dies between steps 2 and 3, capacity is reserved without a booking (under-utilization, **never overselling**). This is the safe failure direction. Exactness would require a transaction; document it as an accepted risk for now. A periodic reconciliation job can recompute `bookedCount` from bookings if this becomes a concern (out of scope).

**Cancel sequence**:

1. Atomically flip the booking: `findOneAndUpdate({ _id, tenantId, userId, status: 'booked' }, { $set: { status: 'cancelled', cancelledAt: now } })`; `404` if none.
2. Guarded decrement: `findOneAndUpdate({ _id: sessionId, tenantId, bookedCount: { $gt: 0 } }, { $inc: { bookedCount: -1 } })`.
3. Run waitlist promotion (Section 5) if the session is still `scheduled`. Promotion itself reserves capacity atomically before creating the promoted booking, so it cannot oversell.

**Why not a transaction first?** The memory-server test setup would need a single-node replica set; the atomic counter gives the same no-oversell guarantee with simpler operations. A transaction is a reasonable hardening step later, especially once pass consumption is added (three documents).

**Capacity updates**: `PATCH /sessions/:id` lowering capacity below `bookedCount` returns `409 CAPACITY_BELOW_BOOKED`; the update uses a filter `{ _id, tenantId, bookedCount: { $lte: newCapacity } }`.

**Session cancellation race**: after setting `status: 'cancelled'`, a booking that passed the reserve filter a moment earlier may still insert. Mitigation: booking creation re-reads the session after insert; if it is now cancelled, cancel the fresh booking and decrement. Add a concurrency test for this.

### 8. Indexes

Declare in each Mongoose schema (existing pattern).

**Activity**
- `{ tenantId: 1, isActive: 1, category: 1 }` — member catalog listing.
- `{ tenantId: 1, name: 1 }` — lookup/sort (non-unique; names may repeat).

**ScheduledSession**
- `{ tenantId: 1, startAt: 1 }` — date-range agenda.
- `{ tenantId: 1, activityId: 1, startAt: 1 }` — filter by activity.
- `{ tenantId: 1, coachId: 1, startAt: 1 }` — coach agenda.
- `{ tenantId: 1, activityId: 1, coachId: 1, startAt: 1 }` **unique** — generation idempotency. Including `coachId` allows two coaches to run the same activity at the same time; **design must confirm** whether `coachId` is mandatory on generated sessions (a missing/`null` coach still participates in the unique key).
- `{ tenantId: 1, status: 1, startAt: 1 }` — cancellation sweeps.

**Booking**
- `{ sessionId: 1, userId: 1 }` **unique** — one row per member/session.
- `{ tenantId: 1, userId: 1, status: 1, createdAt: -1 }` — "my bookings".
- `{ tenantId: 1, sessionId: 1, status: 1 }` — roster and capacity reconciliation.
- `{ tenantId: 1, sessionId: 1, status: 1, userId: 1 }` — attendance/roster lookups.

**WaitlistEntry**
- `{ tenantId: 1, sessionId: 1, status: 1, joinedAt: 1, _id: 1 }` — FIFO promotion and listing.
- `{ tenantId: 1, userId: 1, status: 1, createdAt: -1 }` — "my waitlist".
- `{ sessionId: 1, userId: 1 }` **unique, partial** on `{ status: 'waiting' }` — prevents duplicate active waitlist rows.

### 9. Test strategy

Vitest + Supertest + `mongodb-memory-server`, following the existing suites (`buildApp`, cookie login, `X-CSRF-Token` for mutations, `tests/setup.ts` env). No network. Assert persisted state through models.

**Catalog (or first slice)**
- Activity CRUD happy path; member read excludes inactive; admin-only writes (`403` for member/reception/coach).
- Session create validates activity/coach tenant + role; `404` for cross-tenant activity.
- Date-range listing: inclusive bounds, max-range rejection, sorted `startAt`, inclusive/exclusive cancelled flag.
- Generation: creates the expected occurrences; re-run is idempotent (`created: 0`, `skipped: n`); exceptions skipped; DST boundary produces the correct UTC instants (pick a timezone with DST, e.g. `America/New_York` around a spring-forward date).
- Capacity update below `bookedCount` → `409`.

**Bookings + waitlist (second slice)**
- Book when available → `201`, `bookedCount` increments, booking persisted.
- Book full session → `409 SESSION_FULL`; `bookedCount` unchanged.
- Duplicate booking → `409 ALREADY_BOOKED`; re-book after cancel → `201` and the same row reactivated.
- Book a started/cancelled session → `409`.
- Tenant isolation: booking in tenant B returns `404`; spoofed `x-tenant-id` has no effect (reuse the existing header test pattern).
- RBAC: member cannot list a roster (`403`); coach/reception/admin can; member cannot mark attendance.
- **Oversell concurrency test**: session capacity `5`; fire `20` concurrent `POST /sessions/:id/bookings` from `Promise.all` (distinct authenticated users/tokens). Assert exactly `5` succeed (`201`) and `15` return `409 SESSION_FULL`; then assert `session.bookedCount === 5` and `Booking.countDocuments({ sessionId, status: 'booked' }) === 5`. Repeat with capacity `1` and `10` requests for a sharp assertion.
- **Waitlist promotion**: capacity `1`, A books, B joins, A cancels → B's booking exists (`booked`), B's waitlist row is `promoted`, `bookedCount === 1`; no duplicate promotion on a second cancel.
- **Concurrent cancels**: two booked members cancel at once with two waiters → both waiters promoted exactly once, capacity invariant holds.
- Promotion fallback: the first waiter already has a booking (simulated race) → entry `expired`, next waiter promoted.
- Session cancellation cascade: bookings → `cancelled` (`cancelledBy: 'session_cancelled'`), waitlist → `expired`, `bookedCount === 0`, further booking → `409`.
- Notification port stub records one `waitlistPromoted` call and a thrown port error does not fail the cancellation.

**Test infrastructure note**: `mongodb-memory-server` is single-node, which is fine for atomic `findOneAndUpdate`. No replica set is required unless the design opts into transactions.

### 10. Scope split

The full domain is too large for one reviewable change. Estimated implementation (code + tests): **~1,500–2,000 changed lines** across four models, four modules, and at least two heavy integration suites. The `sdd-phase-common` review budget is **400 changed lines** per PR, so even each half will likely need chained slices.

**Recommendation: split into two changes, catalog first.**

1. **`class-catalog` (first)** — `Activity` + `ScheduledSession` models, CRUD, date-range reads, one-off creation, recurrence generation + dedupe + DST tests. Independently demoable and testable; no booking logic. Forecast: ~700–900 lines → 2 chained PR slices (models/routes, then generation).
2. **`class-booking` (this change, second)** — `Booking` + `WaitlistEntry`, atomic capacity, cancellation, promotion, attendance, roster endpoints, concurrency tests. Depends on `class-catalog`. Forecast: ~800–1,100 lines → 2 chained PR slices (booking core + concurrency, then waitlist/promotion).

If the orchestrator insists on a single change, keep the same boundary as **two chained PR slices inside the change** with a feature branch chain; do not deliver it as one PR. Catalog must still land before booking because every booking references a session.

Rationale for catalog-first: it is a hard dependency, has low risk, and lets the frontend schedule UI (a later change) start while the concurrency-heavy booking work is reviewed.

## Key Alternatives at a Glance

| Decision | Chosen | Rejected | Why |
|---|---|---|---|
| Catalog shape | Activity template + ScheduledSession occurrence | Single embedded collection | Per-occurrence capacity/booking counters |
| Recurrence | Materialize weekly rule | RRULE expansion at read | Atomic counters need real documents; simplest queries |
| Passes | Defer (capacity-only) | Consume credits now | Unresolved refund semantics; multi-document writes |
| Oversell guard | Atomic `$inc` with `$expr` capacity filter | Count-then-insert; transaction | No replica set needed; single-doc atomicity; safe failure mode |
| Waitlist promotion | Instant auto-convert + FIFO atomic claim | Offer/accept with TTL | No scheduler/timers; matches ratified auto-promotion |
| Waitlist ordering | `joinedAt` + `_id` sort | Stored mutable position | No O(n) rewrites |
| Notification | No-op `NotificationPort` seam | Build email/WhatsApp now | Out of delivery scope |

## Risks

- **Oversell if the counter drifts**: any code path that creates/cancels a booking without touching `bookedCount` breaks the invariant. Mitigate with a single `reserve/release` helper, guard clauses, and the concurrency test. A reconciliation script is a future safeguard.
- **Two-document write without a transaction**: process death can leak reserved capacity (under-capacity, not oversell). Accepted and documented; transaction is future hardening.
- **Session-cancellation race**: an in-flight booking may slip past the status flip; needs a post-insert re-check and a test.
- **Timezone/DST**: recurrence generation is the only DST-sensitive code; a new date library decision (`luxon` / `date-fns-tz`) is required in design. Hand-rolled offset math is a bug farm.
- **Scope size**: full domain exceeds the 400-line review budget; if not split, review quality and delivery risk rise sharply.
- **No `Tenant` model**: tenant existence is not enforced (consistent with `User`/`Invitation`); a malformed tenant id is possible in dev. Keep the existing unenforced-ref convention; do not introduce a `Tenant` model in this change.
- **Unique key on generated sessions**: if two coaches may legitimately run the same activity at the same time, the dedupe key must include `coachId`. Confirm in design.
- **Waitlist abuse / duplicates**: the partial unique index covers `waiting`; a user with a `promoted` row must not be able to rejoin while the promoted booking is active. Service-level checks plus the booking unique index cover this.
- **Attendance endpoint timing**: marking `attended/no_show` before `startAt` must be rejected to avoid corrupting reports.
- **CSRF**: all mutations are covered by the global middleware; integration tests must send `X-CSRF-Token`, matching the existing suites.

## Ready for Proposal

**Yes**, with four decisions to ratify before `sdd-propose`:

1. **Scope split**: adopt `class-catalog` first, then `class-booking` (recommended), or keep one change delivered as two chained slices.
2. **Passes deferred**: booking is capacity-only; `passes-and-credits` becomes a follow-up change.
3. **Waitlist no-response policy**: instant auto-conversion (recommended) vs an offer/accept window (needs a scheduler).
4. **Recurrence timezone tooling**: accept a small date library (`luxon` or `date-fns-tz`) for DST-correct materialization.
