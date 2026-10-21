# session-scheduling Specification

## Purpose

Concrete, bookable session occurrences: tenant-scoped scheduling, date-range agenda reads, DST-correct weekly materialization, and capacity/status management referenced by `booking-and-waitlist`.

## ADDED Requirements

### Requirement: Scheduled Session Records

The backend SHALL persist session occurrences with `tenantId`, `activityId`, `coachId?`, `startAt` (UTC), `endAt` (UTC), `timezone` (IANA zone), `capacity` (integer ≥ 1), `bookedCount` (integer, default `0`), `location?`, `zone?`, `status` (`scheduled | cancelled`, default `scheduled`), `cancelledAt?`, `cancellationReason?`, `source` (`manual | generated`), and `generationKey?`. `endAt` MUST be derived from `startAt` plus the session duration at write time and stored, not computed at read. `capacity` and the duration SHALL default to the activity's `defaultCapacity` and `durationMinutes` when omitted. `activityId` MUST reference an active activity in the same tenant and `coachId`, when present, MUST reference a same-tenant user holding `coach`.

#### Scenario: One-off session inherits activity defaults

- GIVEN an active activity with `durationMinutes: 60` and `defaultCapacity: 20`
- WHEN staff create a session supplying only `startAt`, `timezone`, and `activityId`
- THEN the response SHALL be `201` with `source: "manual"` and `bookedCount: 0`
- AND `endAt` SHALL equal `startAt` plus 60 minutes

#### Scenario: Invalid activity or zone is rejected

- GIVEN a foreign-tenant activity or a non-IANA timezone
- WHEN a session create request arrives
- THEN the response SHALL be `404 ACTIVITY_NOT_FOUND` or `400 VALIDATION_ERROR` respectively
- AND no session SHALL be persisted

### Requirement: Agenda Query by Date Range

`GET /sessions` MUST require `from` and `to`, MUST reject ranges longer than 92 days with `400 RANGE_TOO_LARGE`, SHALL return sessions sorted by `startAt` ascending, and SHALL exclude cancelled sessions unless `includeCancelled=true`. It MUST support `activityId` and `coachId` filters and SHALL expose `capacity`, `bookedCount`, and `availableSpots` (`capacity - bookedCount`) per session.

#### Scenario: Date-range agenda is ordered and bounded

- GIVEN sessions inside and outside a requested range
- WHEN an actor queries `from`/`to`
- THEN only in-range sessions SHALL be returned, ordered by `startAt`
- AND each SHALL report `availableSpots`

#### Scenario: Missing or oversized range is rejected

- GIVEN `to` missing, or `to - from` of 120 days
- WHEN the agenda is queried
- THEN the response SHALL be `400`

#### Scenario: Cancelled sessions are opt-in

- GIVEN a cancelled session in the range
- WHEN the query omits `includeCancelled`
- THEN it SHALL be absent; with `includeCancelled=true` it SHALL be present

### Requirement: Timezone-Aware Instant Derivation

Local wall-clock inputs MUST be converted to UTC using IANA zone rules supplied by `luxon`; hand-rolled offset arithmetic MUST NOT be used. Nonexistent local times (spring-forward gap) SHALL be shifted forward by the gap; ambiguous local times (fall-back overlap) SHALL resolve to the earlier instant. Stored `startAt`/`endAt` MUST be UTC and the originating `timezone` MUST be retained.

#### Scenario: Spring-forward gap shifts forward

- GIVEN `America/New_York`, `2027-03-14`, `startTime: "02:30"`
- WHEN the occurrence is materialized
- THEN its UTC instant SHALL correspond to local `03:30` (UTC-4)

#### Scenario: Fall-back overlap chooses the earlier instant

- GIVEN `America/New_York`, `2027-11-07`, `startTime: "01:30"`
- WHEN the occurrence is materialized
- THEN the stored UTC instant SHALL be the first (EDT, UTC-4) occurrence

### Requirement: Weekly Recurrence Materialization

`POST /sessions/generate` SHALL accept `activityId`, `coachId?`, `weekdays` (ISO `1..7`), `startTime` (`HH:mm`), optional `durationMinutes`/`capacity`/`location`/`zone`, `timezone`, `from`, `to`, and `exceptions[]` (local dates). It SHALL create one session per matching local weekday within the inclusive `from`/`to` bounds, skip exception dates, and cap the horizon at 112 days per call (`400 RANGE_TOO_LARGE` beyond). Generation MUST be idempotent: an occurrence already existing for the same `(tenantId, activityId, coachId, startAt)` MUST be skipped, including cancelled occurrences, and the response SHALL report `created`, `skipped`, and `sessions`.

#### Scenario: Weekly grid is materialized

- GIVEN `weekdays: [1,3,5]` over four weeks with no exceptions
- WHEN generation runs once
- THEN twelve sessions SHALL be created with `source: "generated"` and a `generationKey`
- AND `created: 12`, `skipped: 0`

#### Scenario: Re-running the same rule creates no duplicates

- GIVEN a grid already generated
- WHEN the same rule is submitted again
- THEN `created` SHALL be `0` and `skipped` SHALL equal the existing count
- AND the session count SHALL be unchanged

#### Scenario: Exceptions and horizon limits

- GIVEN an exception date inside the range, and separately a range of 120 days
- WHEN generation runs
- THEN the exception date SHALL produce no session
- AND the oversized range SHALL return `400 RANGE_TOO_LARGE`

### Requirement: Session Capacity and Cancellation

`PATCH /sessions/:id` SHALL update time, coach, location, zone, and capacity. Lowering `capacity` below `bookedCount` MUST return `409 CAPACITY_BELOW_BOOKED` without modifying the session. `DELETE /sessions/:id` SHALL mark the session `cancelled` with `cancelledAt` and an optional reason instead of removing it, and SHALL cascade to bookings and waitlist exactly as `booking-and-waitlist` specifies. Changing time or zone MUST recompute `endAt` and SHALL preserve existing bookings.

#### Scenario: Capacity cannot drop below booked

- GIVEN a session with `capacity: 5` and `bookedCount: 4`
- WHEN staff set `capacity: 3`
- THEN the response SHALL be `409 CAPACITY_BELOW_BOOKED`
- AND the session SHALL remain unchanged

#### Scenario: Delete cancels rather than removes

- GIVEN a scheduled session with bookings
- WHEN staff delete it
- THEN its `status` SHALL be `cancelled` and `cancelledAt` SHALL be set
- AND it SHALL be visible only with `includeCancelled=true`

### Requirement: Session Access Control and Tenancy

Reads SHALL be available to any authenticated actor with a tenant. Creation, generation, update, and cancellation MUST require `admin` or `reception`; roster and waitlist reads MUST require `reception`, `coach`, or `admin`. Every query MUST filter by the token-derived `tenantId`, and foreign-tenant session identifiers MUST return `404 SESSION_NOT_FOUND`.

#### Scenario: Member cannot mutate the timetable

- GIVEN an authenticated `member`
- WHEN they call any session write endpoint
- THEN the response SHALL be `403`

#### Scenario: Cross-tenant session is not enumerable

- GIVEN a session owned by tenant B
- WHEN a tenant A actor requests `GET /sessions/:id`
- THEN the response SHALL be `404 SESSION_NOT_FOUND`
