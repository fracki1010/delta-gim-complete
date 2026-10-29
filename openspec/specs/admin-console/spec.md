# admin-console Specification

## Purpose

Admin surfaces: activity catalog, weekly schedule, and staff team management.

## Requirements

### Requirement: Activity Catalog Management

The admin console SHALL list active and inactive activity templates as a searchable card catalog (category filters, metrics, and an inactive toggle) and allow creating, editing, deactivating, and reactivating them. Submission MUST validate name, category (`cross | cycle | other`), duration and capacity (integers ≥ 1), color (`#RRGGBB`), and optional location, zone, icon, and default coach. Deactivation MUST require confirmation and preserve the template for existing sessions. Successful mutations MUST refresh the list and show feedback; rejected mutations MUST surface the API error without discarding entered values.

#### Scenario: Admin creates an activity

- GIVEN an authenticated `admin` on the catalog
- WHEN they submit a valid new template
- THEN it SHALL appear in the list without a page reload

#### Scenario: Invalid form is blocked

- GIVEN a form with duration `0` or color `orange`
- WHEN the admin submits
- THEN client validation SHALL block the request

### Requirement: Weekly Schedule Management

The console SHALL present a week-based schedule for a selected week with week navigation, optional cancelled sessions, and activity, time, coach, capacity, booked count, and available spots per session. It SHALL support creating and editing one-off sessions using activity defaults and cancelling a session with confirmation and an optional reason. Capacity below the booked count MUST be rejected and surfaced.

#### Scenario: Week grid shows sessions

- GIVEN sessions in the selected week
- WHEN the admin opens that week
- THEN sessions SHALL be listed in start-time order
- AND cancelled sessions SHALL appear only when requested

#### Scenario: Capacity below booked is refused

- GIVEN a session with four booked seats
- WHEN the admin sets capacity to three
- THEN the error SHALL be shown
- AND the session SHALL remain unchanged

### Requirement: Recurrence Generation

The console SHALL generate a weekly recurrence from an activity, optional coach, weekdays, start time, timezone, date bounds, optional duration and capacity overrides, and exception dates. The result MUST report created and skipped occurrences. Re-running an identical rule MUST NOT create duplicates and SHALL report every occurrence as skipped. Invalid or oversized ranges MUST surface the API error.

#### Scenario: Weekly grid is generated

- GIVEN weekdays Monday, Wednesday, Friday over four weeks
- WHEN the admin submits the rule
- THEN the created count SHALL be reported
- AND the sessions SHALL appear in the schedule

#### Scenario: Re-running is idempotent

- GIVEN an already generated rule
- WHEN the admin submits it again
- THEN created SHALL be zero
- AND every occurrence SHALL be reported as skipped

### Requirement: Staff Team and Invitations

The console SHALL list invitations with email, role, status, and expiry, allow issuing an invitation for `member`, `reception`, `coach`, or `admin`, and allow revoking a pending invitation. `super_admin` MUST NOT be assignable. The console SHALL list current staff users with name, email, roles, and status. Invitation failures such as a duplicate pending invitation MUST be surfaced.

#### Scenario: Admin invites a coach

- GIVEN a valid email and role `coach`
- WHEN the admin submits the invitation
- THEN it SHALL appear with status `pending`

#### Scenario: Staff roles are visible

- GIVEN active staff in the tenant
- WHEN the admin opens Team
- THEN each member's name, email, and roles SHALL be listed

### Requirement: Admin Authorization Handling

Every admin surface MUST require `admin` or `super_admin` at the route and MUST render an API `403` as a forbidden error state. Other staff roles MUST be redirected away.

#### Scenario: Non-admin is redirected

- GIVEN an authenticated `coach`
- WHEN they open an admin route
- THEN they SHALL be redirected to a permitted staff destination
