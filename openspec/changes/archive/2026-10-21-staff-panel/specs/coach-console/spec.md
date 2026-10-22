# coach-console Specification

## Purpose

Coach-facing surfaces: their own sessions, the member roster, and attendance marking.

## Requirements

### Requirement: Coach Session Agenda

The coach console SHALL list sessions where the authenticated coach is assigned, within a bounded date range, and SHALL support day and week navigation. Cancelled sessions SHALL be excluded unless explicitly requested. Each entry MUST show activity, start time, capacity, booked count, and available spots.

#### Scenario: Only own sessions are listed

- GIVEN sessions assigned to the current coach and to another coach
- WHEN the coach opens My sessions
- THEN only sessions assigned to them SHALL be listed

#### Scenario: Empty agenda is explicit

- GIVEN no sessions assigned in the selected range
- WHEN the agenda renders
- THEN an empty state SHALL be shown
- AND it SHALL NOT be shown as an error

#### Scenario: Cancelled sessions are opt-in

- GIVEN a cancelled session in the range
- WHEN the coach has not requested cancelled sessions
- THEN it SHALL be absent

### Requirement: Roster with Member Identity

The roster view SHALL show every booked member with name and email, not an opaque identifier. It SHALL also show the session waitlist in FIFO order with derived positions. Attendance status MUST be shown per member, and counts MUST match the session's booked count.

#### Scenario: Roster shows member names

- GIVEN a session with booked members
- WHEN the coach opens its roster
- THEN each entry SHALL show the member's name and email
- AND its attendance status SHALL be visible

#### Scenario: Waitlist order is preserved

- GIVEN several waiting members
- WHEN the roster renders
- THEN they SHALL appear in queue order with positions
- AND they SHALL be distinguishable from booked members

#### Scenario: Roster request fails

- GIVEN the roster request returns an error
- WHEN the view renders
- THEN an error state with retry SHALL be shown

### Requirement: Attendance Marking

The coach SHALL mark a booked member as `attended` or `no_show`. Marking MUST be available from `ATTENDANCE_WINDOW_MINUTES` before the session `startAt`; earlier attempts MUST surface `409 SESSION_NOT_STARTED` without changing the booking. Only `booked` members SHALL be markable. Successful marking MUST update the roster without a full page reload, and failures MUST restore the prior state and show feedback.

#### Scenario: Mark a member attended

- GIVEN a session inside or after the attendance window with a booked member
- WHEN the coach marks them `attended`
- THEN the roster SHALL show them as attended

#### Scenario: Mark a member as no-show

- GIVEN a booked member in an open window
- WHEN the coach marks them `no_show`
- THEN the roster SHALL show them as no-show

#### Scenario: Too early is rejected

- GIVEN a session earlier than the attendance window
- WHEN the coach marks attendance
- THEN the `SESSION_NOT_STARTED` error SHALL be shown
- AND the booking SHALL remain `booked`

#### Scenario: Already marked member cannot transition again

- GIVEN a member already marked `attended`
- WHEN the coach attempts another status
- THEN the action SHALL NOT change the booking

### Requirement: Coach Authorization Handling

Coach surfaces MUST require `coach`, `admin`, or `super_admin` at the route and MUST render an API `403` as a forbidden error state. A `member` MUST NOT reach coach routes.

#### Scenario: Member is redirected

- GIVEN an authenticated `member`
- WHEN they request a coach route
- THEN they SHALL be redirected away

#### Scenario: API forbidden shows an error

- GIVEN a coach page whose query returns `403`
- WHEN it renders
- THEN a forbidden error SHALL be shown
- AND no roster data SHALL appear
