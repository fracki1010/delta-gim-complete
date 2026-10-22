# reception-console Specification

## Purpose

Front-desk surfaces: today's sessions, member lookup, session rosters, and desk check-in.

## Requirements

### Requirement: Desk Session Rail

The reception console SHALL show today's sessions in start-time order as a selectable rail. Selecting a session MUST reveal its roster inline, including booked members and waitlisted members, so the receptionist does not leave the day view. Each session MUST show activity, time, coach, capacity, booked count, and available spots.

#### Scenario: Today's sessions are listed

- GIVEN sessions scheduled for today
- WHEN the receptionist opens the desk
- THEN they SHALL be ordered by start time

#### Scenario: Selecting a session reveals its roster

- GIVEN a session block on the rail
- WHEN the receptionist selects it
- THEN its roster SHALL be shown inline
- AND the rail SHALL remain visible

#### Scenario: Cancelled sessions are distinguishable

- GIVEN a cancelled session today
- WHEN it is shown
- THEN it SHALL be visually marked as cancelled

### Requirement: Member Lookup

The reception console SHALL search tenant members by name or email and display matching results with name, email, and roles. Results MUST be limited to the current tenant and MUST NOT expose inactive or foreign-tenant users. Lookup MUST allow finding a member who is booked on a session without knowing their internal identifier.

#### Scenario: Search by name or email

- GIVEN a member whose name matches the query
- WHEN the receptionist searches
- THEN matching members SHALL be listed with name and email

#### Scenario: No match is an empty state

- GIVEN a query matching no member
- WHEN the search completes
- THEN an empty state SHALL be shown

#### Scenario: Tenant isolation

- GIVEN members in another tenant
- WHEN the receptionist searches
- THEN none of those members SHALL appear

#### Scenario: Lookup failure

- GIVEN the lookup request fails
- WHEN the results render
- THEN an error state with retry SHALL be shown

### Requirement: Roster and Desk Check-In

The reception console SHALL show every roster entry with the member's name and email and SHALL let the receptionist check a booked member in by marking them `attended` or mark them `no_show`. Check-in MUST be available from `ATTENDANCE_WINDOW_MINUTES` before the session `startAt`; earlier attempts MUST surface `409 SESSION_NOT_STARTED` without changing the booking. Only `booked` members SHALL be markable. Feedback MUST confirm success, and failures MUST leave the roster unchanged.

#### Scenario: Check in a member at the desk

- GIVEN a session inside the attendance window with a booked member
- WHEN the receptionist checks them in
- THEN the roster SHALL show them as attended

#### Scenario: Mark a no-show

- GIVEN a booked member in an open window
- WHEN the receptionist marks them `no_show`
- THEN the roster SHALL show them as no-show

#### Scenario: Check-in before the window is rejected

- GIVEN a session earlier than the attendance window
- WHEN the receptionist checks a member in
- THEN the `SESSION_NOT_STARTED` error SHALL be shown
- AND the booking SHALL remain `booked`

#### Scenario: Waitlist is visible but not checkable

- GIVEN a session with waiting members
- WHEN the roster renders
- THEN waitlisted members SHALL appear with their position
- AND they SHALL NOT be check-in actions

### Requirement: Reception Authorization Handling

Reception surfaces MUST require `reception`, `admin`, or `super_admin` at the route and MUST render an API `403` as a forbidden error state. A `member` or `coach` without reception duties MUST NOT reach the desk.

#### Scenario: Coach is redirected from the desk

- GIVEN an authenticated `coach`
- WHEN they request the desk route
- THEN they SHALL be redirected away

#### Scenario: API forbidden shows an error

- GIVEN a desk query returning `403`
- WHEN it renders
- THEN a forbidden error SHALL be shown
- AND no member data SHALL appear
