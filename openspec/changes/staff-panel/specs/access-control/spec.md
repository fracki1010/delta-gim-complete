# Delta for access-control

## ADDED Requirements

### Requirement: Attendance Check-In Window

The backend SHALL allow `reception`, `coach`, and `admin` to transition a `booked` booking to `attended` or `no_show` from `ATTENDANCE_WINDOW_MINUTES` before the session `startAt`, in addition to at or after `startAt`. Before that instant, attendance requests MUST be rejected with `409 SESSION_NOT_STARTED` and MUST NOT modify the booking. The window MUST come from validated runtime configuration and defaults to `30` minutes; a value of `0` SHALL allow attendance only at or after `startAt`. `super_admin` SHALL satisfy the role gate as with any tenant role. A `member` MUST NOT mark attendance.

#### Scenario: Check-in inside the window is allowed

- GIVEN a `booked` booking and `ATTENDANCE_WINDOW_MINUTES` of `30`
- WHEN staff mark attendance 20 minutes before `startAt`
- THEN the transition SHALL be accepted

#### Scenario: Boundary is inclusive

- GIVEN a `booked` booking and a window of `30`
- WHEN staff mark attendance exactly 30 minutes before `startAt`
- THEN the transition SHALL be accepted

#### Scenario: Too early is rejected

- GIVEN a `booked` booking and a window of `30`
- WHEN staff mark attendance 31 minutes before `startAt`
- THEN the response SHALL be `409 SESSION_NOT_STARTED`
- AND the booking SHALL remain `booked`

#### Scenario: Zero window restores the post-start rule

- GIVEN `ATTENDANCE_WINDOW_MINUTES` of `0` and a future `startAt`
- WHEN staff mark attendance
- THEN the response SHALL be `409 SESSION_NOT_STARTED`

#### Scenario: Member cannot mark attendance

- GIVEN an authenticated `member`
- WHEN they attempt to mark attendance
- THEN the response SHALL be `403`
