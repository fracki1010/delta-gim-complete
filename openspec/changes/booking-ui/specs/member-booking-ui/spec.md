# Delta for member-booking-ui

## ADDED Requirements

### Requirement: Weekly Agenda and Client-Side Filters

The screen SHALL render a greeting, month label, day carousel, activity-category pills, and the selected day's class cards. It MUST load the visible week with ONE `GET /sessions` query and apply day and activity-category filters client-side without further requests. Sessions MUST be grouped by local day using the session IANA `timezone` and ordered by `startAt`. The passes/credits pill MUST NOT render.

#### Scenario: Local filtering

- GIVEN the current week is loaded
- WHEN a day or activity pill is selected
- THEN cards SHALL update without a new agenda request

#### Scenario: Week change refetches once

- GIVEN the current week
- WHEN the member moves to another week
- THEN one agenda query SHALL issue

### Requirement: Class Cards and Availability

Cards SHALL show activity name, time range, location or zone, and a neutral coach placeholder; waitlist depth MUST NOT be fabricated. Availability MUST derive from `availableSpots` with `LAST_SPOTS_THRESHOLD = 3`: zero sold out, one to three last spots, above three free. Sessions at or before now MUST NOT offer book or waitlist actions.

#### Scenario: Availability thresholds

- GIVEN `availableSpots` of 5, 3, and 0
- WHEN cards render
- THEN they SHALL show free, last-spots, and sold-out states

#### Scenario: Started session

- GIVEN a session that started
- WHEN its card renders
- THEN no book or waitlist action SHALL appear

### Requirement: Booking and Cancellation

Booking SHALL use `POST /sessions/:sessionId/bookings` in one tap; cancelling SHALL use `DELETE /bookings/:id` from Mis Clases. Both MUST optimistically update agenda availability and member bookings, disable while pending, and roll back with a message on failure (`SESSION_FULL`, `ALREADY_BOOKED`, `SESSION_STARTED`, `SESSION_CANCELLED`). Agenda and bookings queries MUST invalidate on settle.

#### Scenario: One-tap booking

- GIVEN a session with free spots
- WHEN the member taps Book
- THEN availability SHALL decrease immediately
- AND the booking SHALL appear in Mis Clases

#### Scenario: Cancel releases spot

- GIVEN a future booking
- WHEN the member cancels it
- THEN it SHALL leave the active list and the session's spots SHALL increase

#### Scenario: Failure rolls back

- GIVEN a booking or cancellation request fails
- WHEN the error returns
- THEN the optimistic change SHALL revert and a message SHALL show

### Requirement: Waitlist Join and Leave

A sold-out, not-started session SHALL offer `POST /sessions/:sessionId/waitlist`. Joining MUST invalidate and refetch rather than set a position, MUST confirm the server position, and MUST message `SESSION_AVAILABLE`, `ALREADY_WAITLISTED`, and `ALREADY_BOOKED`. Mis Clases SHALL leave a waiting entry via `DELETE /waitlist/:id`.

#### Scenario: Join confirms position

- GIVEN a full session with no existing entry
- WHEN the member joins
- THEN the returned position SHALL be shown after refetch

#### Scenario: Free seat

- GIVEN a session with free spots
- WHEN the member attempts to join
- THEN `SESSION_AVAILABLE` SHALL prompt booking and no entry SHALL appear

### Requirement: Mis Clases Lists

Mis Clases SHALL list bookings from `GET /bookings/me` and waitlist entries from `GET /waitlist/me` with timing, activity, status, and cancel or leave action. An empty result MUST render an empty state linking back to Reservar.

#### Scenario: Lists

- GIVEN one booking and one waiting entry
- WHEN Mis Clases renders
- THEN both SHALL appear with status and action

#### Scenario: No bookings

- GIVEN no bookings or waitlist entries
- WHEN Mis Clases renders
- THEN an empty state SHALL appear

### Requirement: Screen States and Member Gating

The area MUST require the member guard (which also admits `super_admin`), taking identity from the authenticated user with no token read in JavaScript. Loading MUST render card skeletons with the shell visible; classless days or weeks MUST render an empty state with guidance; failures MUST render a retryable error. Copy MUST be English and a WhatsApp support banner SHALL be present.

#### Scenario: State rendering

- GIVEN agenda data is pending, empty, or failing
- WHEN the screen renders
- THEN skeletons, an empty state, or a retryable error SHALL render

#### Scenario: Non-member blocked

- GIVEN an authenticated non-member
- WHEN they request the area
- THEN booking content SHALL NOT render and the guard fallback SHALL apply
