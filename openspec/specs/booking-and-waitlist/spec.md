# booking-and-waitlist Specification

## Purpose

Capacity-safe member bookings and a FIFO waitlist: atomic no-oversell reservation, pass-credit charging, self-service cancellation with credit refund, roster and attendance, and automatic promotion of the earliest waiter. In-app payments remain out of scope (passes are granted at reception). See `passes-and-credits` for the credit ledger.

## Requirements

### Requirement: Booking Records

The backend SHALL persist bookings with `tenantId`, `sessionId`, `userId`, `status` (`booked | cancelled | attended | no_show`), `bookedAt`, `cancelledAt?`, `cancelledBy?` (`member | staff | session_cancelled`), and `attendedAt?`. There MUST be at most one booking row per `(sessionId, userId)`; the acting `userId` MUST come from the verified token and MUST NOT be accepted from the request body. `GET /bookings/me` SHALL return only the actor's bookings, newest first, filterable by `status`, `from`, and `to`.

#### Scenario: Member books for themselves

- GIVEN a scheduled session with free capacity
- WHEN a member `POST /sessions/:sessionId/bookings`
- THEN the response SHALL be `201` with `status: "booked"`
- AND `userId` SHALL equal the token actor

#### Scenario: Body-supplied user identity is ignored

- GIVEN a member sending `{ "userId": "<other-user>" }`
- WHEN the booking is created
- THEN the persisted `userId` SHALL be the token actor

#### Scenario: Member list is self-scoped and ordered

- GIVEN bookings from several members
- WHEN a member calls `GET /bookings/me`
- THEN only their own bookings SHALL be returned, newest first

### Requirement: Atomic Capacity Reservation

Booking creation MUST reserve capacity with a single-document atomic conditional update that increments `bookedCount` only when the session is `scheduled`, `startAt > now`, and `bookedCount < capacity`. The system MUST NOT oversell. Booking creation MUST also consume exactly one credit from the member's active pass (not expired, `remaining > 0`) using a single-document atomic conditional update, and MUST reject with `409 NO_ACTIVE_PASS` when none is usable. Any downstream failure (seat reservation or booking persistence) MUST compensate both the seat and the consumed credit. Cancellation SHALL refund the consumed credit exactly once.

#### Scenario: Twenty concurrent requests on five seats

- GIVEN a session with `capacity: 5`
- WHEN 20 distinct authenticated members book concurrently
- THEN exactly five SHALL return `201` and fifteen `409 SESSION_FULL`
- AND `bookedCount` SHALL equal 5 and five `booked` rows SHALL exist

#### Scenario: Reservation failure does not leak seats

- GIVEN a reservation succeeds but booking persistence fails
- WHEN the service compensates
- THEN `bookedCount` SHALL return to its prior value
- AND no booking row SHALL remain

### Requirement: Booking Eligibility and Duplicate Handling

A booking MUST be rejected with `409 ALREADY_BOOKED` when an active booking exists, `409 SESSION_FULL` when no seat is available, `409 SESSION_STARTED` when `startAt <= now`, and `409 SESSION_CANCELLED` when the session is cancelled. An already cancelled booking SHALL be reactivated in place on re-booking, preserving the single-row invariant.

#### Scenario: Duplicate booking is rejected

- GIVEN a member already `booked` on a session
- WHEN they book again
- THEN the response SHALL be `409 ALREADY_BOOKED`
- AND `bookedCount` SHALL NOT increase

#### Scenario: Re-booking reactivates the same row

- GIVEN a member who cancelled and the session still has a free seat
- WHEN they book again
- THEN the response SHALL be `201`
- AND the original booking document SHALL be `booked` with a new `bookedAt`

### Requirement: Member Cancellation and FIFO Promotion

Cancelling MUST be allowed for the owning member while the session has not started, and for `reception` or `admin` on anyone's behalf, returning `204`. Cancellation SHALL flip the booking to `cancelled`, decrement `bookedCount` only when it is above zero, refund the consumed pass credit, and then promote waiters. Promotion MUST atomically claim the earliest `waiting` entry ordered by `joinedAt` then `_id`, mark it `promoted`, reserve capacity with the same atomic guard, and create or reactivate that member's booking, so two concurrent cancellations MUST NOT promote the same waiter or oversell. Promotion MUST consume one pass credit exactly like a direct booking. A candidate without a usable active pass MUST remain `waiting` (keeping their FIFO position) and be skipped for the current promotion pass; any other non-bookable candidate (e.g. already holds a booking) MUST be marked `expired`. The next eligible waiter is considered, bounded to 10 attempts. Promotion notification MUST go through a no-op `NotificationPort` whose failure MUST NOT roll back the promotion.

#### Scenario: Earliest waiter is promoted once

- GIVEN capacity 1 with member A booked and member B waiting
- WHEN A cancels
- THEN B SHALL have a `booked` booking and their entry SHALL be `promoted`
- AND `bookedCount` SHALL be 1
- AND a repeated promotion pass SHALL NOT create a second booking for B

#### Scenario: Non-bookable waiter is skipped

- GIVEN the earliest waiter already holds a booking from a race
- WHEN promotion runs
- THEN that entry SHALL be `expired`
- AND the next waiting entry SHALL be promoted

#### Scenario: Waiter without credits is skipped

- GIVEN the earliest waiter has no usable pass credit
- WHEN promotion runs
- THEN that entry SHALL remain `waiting` with its FIFO position
- AND the next waiter with a usable credit SHALL be promoted

#### Scenario: Notification failure does not fail cancellation

- GIVEN the notification port throws
- WHEN a cancellation promotes a waiter
- THEN the cancellation and promotion SHALL still succeed

### Requirement: FIFO Waitlist Membership

A member MAY join the waitlist only when the session is `scheduled`, has not started, and is full (`bookedCount >= capacity`). Joining a session with a free seat MUST return `409 SESSION_AVAILABLE`; an existing waiting entry MUST return `409 ALREADY_WAITLISTED`; an active booking MUST return `409 ALREADY_BOOKED`. Ordering SHALL be FIFO by `joinedAt` with `_id` as tiebreaker, and position SHALL be derived rather than stored. A member MUST hold at most one `waiting` entry per session. Leaving the waitlist MUST return `204` and MUST NOT trigger promotion.

#### Scenario: Member joins a full session

- GIVEN a full, not-started session with no active waitlist entry
- WHEN the member joins
- THEN the response SHALL be `201` with their FIFO position
- AND `bookedCount` SHALL remain unchanged

#### Scenario: Free seat cannot be waitlisted

- GIVEN a session with `availableSpots > 0`
- WHEN a member joins the waitlist
- THEN the response SHALL be `409 SESSION_AVAILABLE`

#### Scenario: Leaving frees the queue without promotion

- GIVEN a member waiting at position 2
- WHEN they leave
- THEN the response SHALL be `204`
- AND no booking SHALL be created for anyone

### Requirement: Roster and Attendance

`GET /sessions/:id/bookings` and `GET /sessions/:id/waitlist` SHALL return staff-only rosters, the waitlist in FIFO order with derived positions, and each entry SHALL carry the enriched member summary. `PATCH /sessions/:sessionId/bookings/:bookingId/attendance` MUST require `reception`, `coach`, or `admin`, MUST accept only `attended` or `no_show`, MUST only transition a `booked` booking, and MUST reject with `409 SESSION_NOT_STARTED` only before the attendance window opens. Staff MAY mark attendance from `ATTENDANCE_WINDOW_MINUTES` before `startAt`; a window of `0` SHALL allow attendance only at or after `startAt`.

(Previously: attendance was always rejected with `409 SESSION_NOT_STARTED` before `startAt`, and rosters exposed only `userId`.)

#### Scenario: Coach marks attendance after the start

- GIVEN a session past `startAt` with a booked member
- WHEN a coach marks them `attended`
- THEN the booking SHALL be `attended` with `attendedAt` set

#### Scenario: Check-in inside the window is accepted

- GIVEN a booked member and an attendance window of 30 minutes
- WHEN staff mark attendance 15 minutes before `startAt`
- THEN the booking SHALL be `attended`
- AND `attendedAt` SHALL be set

#### Scenario: Attendance before the window is rejected

- GIVEN a booked member and an attendance window of 30 minutes
- WHEN staff mark attendance 40 minutes before `startAt`
- THEN the response SHALL be `409 SESSION_NOT_STARTED`
- AND the booking SHALL remain `booked`

#### Scenario: Zero window requires the start

- GIVEN an attendance window of `0` and a session whose `startAt` is in the future
- WHEN staff mark attendance
- THEN the response SHALL be `409 SESSION_NOT_STARTED`

### Requirement: Session Cancellation Cascade

Cancelling a session MUST set every `booked` booking to `cancelled` with `cancelledBy: "session_cancelled"`, mark all `waiting` entries `expired`, set `bookedCount` to `0`, and refund each cancelled booking's consumed pass credit exactly once. Bookings created concurrently with the cancellation MUST be detected by a post-insert status re-check and cancelled.

#### Scenario: Cascade clears the session

- GIVEN a session with two booked members and one waiter
- WHEN the session is cancelled
- THEN both bookings SHALL be `cancelled` with `cancelledBy: "session_cancelled"`
- AND the waitlist entry SHALL be `expired`
- AND `bookedCount` SHALL be 0

#### Scenario: In-flight booking is corrected

- GIVEN a booking that reserved capacity just before the session was cancelled
- WHEN the post-insert status check runs
- THEN that booking SHALL be cancelled and its seat released

### Requirement: Booking Access Control and Tenancy

Members MUST only read and cancel their own bookings (`GET /bookings/me`, `DELETE /bookings/:id`) and their own waitlist entries (`GET /waitlist/me`, `DELETE /waitlist/:id`); staff with `reception` or `admin` MAY cancel on behalf, and `coach` MAY read rosters only. Every query MUST filter by the token-derived `tenantId`, and foreign-tenant identifiers MUST return `404 BOOKING_NOT_FOUND` or `404 WAITLIST_ENTRY_NOT_FOUND`.

#### Scenario: Member cannot cancel another member's booking

- GIVEN a booking owned by someone else in the same tenant
- WHEN a member attempts to cancel it
- THEN the response SHALL be `403`

#### Scenario: Cross-tenant booking is not enumerable

- GIVEN a booking owned by tenant B
- WHEN a tenant A actor requests it
- THEN the response SHALL be `404 BOOKING_NOT_FOUND`
