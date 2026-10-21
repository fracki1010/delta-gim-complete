# Delta for booking-and-waitlist

## MODIFIED Requirements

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
