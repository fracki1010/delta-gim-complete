# staff-shell Specification

## Purpose

Role-aware shell and navigation for staff (`reception`, `coach`, `admin`, and `super_admin`) under `/staff`, coexisting with the member area.

## Requirements

### Requirement: Role-Aware Staff Shell

The frontend SHALL render every `/staff` route inside a persistent staff shell with an app bar (product identity and user menu) and a navigation drawer. The drawer MUST be permanent on desktop widths and temporary on mobile. Destinations MUST be filtered by the authenticated user's roles; `super_admin` SHALL see every destination. The shell MUST use the existing theme tokens and typography.

#### Scenario: Admin sees every destination

- GIVEN an authenticated `admin`
- WHEN the staff shell renders
- THEN Desk, Schedule, Activities, and Team SHALL be listed
- AND no non-staff destination SHALL be listed

#### Scenario: Coach sees only coach destinations

- GIVEN an authenticated `coach`
- WHEN the staff shell renders
- THEN My sessions and Schedule SHALL be listed
- AND Activities and Team SHALL NOT be listed

#### Scenario: Chrome persists across staff routes

- GIVEN a staff user on Schedule
- WHEN they navigate to My sessions
- THEN the same app bar and drawer SHALL remain mounted
- AND the active destination SHALL be marked

#### Scenario: Mobile drawer is temporary

- GIVEN a narrow viewport
- WHEN the user opens navigation and selects a destination
- THEN the drawer SHALL overlay the page and close after selection

### Requirement: Staff Route Grants

Each `/staff` child route MUST declare the roles permitted to view it, in addition to the area-level staff gate. Unauthenticated visitors MUST be sent to login. A user holding both `member` and a staff role SHALL reach both areas without losing member navigation.

#### Scenario: Forbidden staff URL redirects

- GIVEN an authenticated `coach`
- WHEN they open `/staff/activities` directly
- THEN they SHALL be redirected to a permitted staff destination
- AND the activity page SHALL NOT render

#### Scenario: Guest cannot reach staff

- GIVEN an unauthenticated visitor
- WHEN they request any `/staff` route
- THEN they SHALL be redirected to login

#### Scenario: Dual-role user keeps both areas

- GIVEN a user with roles `member` and `coach`
- WHEN they navigate between `/member` and `/staff`
- THEN both trees SHALL render for them

### Requirement: Default Staff Landing

Visiting `/staff` MUST redirect to the first destination the actor may access: `admin` to the activity catalog, `coach` to the schedule filtered to their sessions, and `reception` to the desk. No empty overview page SHALL render.

#### Scenario: Admin lands on the catalog

- GIVEN an authenticated `admin`
- WHEN they open `/staff`
- THEN the activity catalog SHALL render

#### Scenario: Coach lands on their schedule

- GIVEN an authenticated `coach`
- WHEN they open `/staff`
- THEN the schedule filtered to their sessions SHALL render

#### Scenario: Reception lands on the desk

- GIVEN an authenticated `reception`
- WHEN they open `/staff`
- THEN the desk SHALL render

### Requirement: Forbidden and Failure Handling

Staff pages MUST render an explicit error state when the API returns `403`, displaying no privileged data and not crashing. Navigation filtering MUST be treated as user experience only; a hidden destination MUST NOT be assumed denied, and a direct request returning `403` MUST be shown as forbidden rather than as an empty result.

#### Scenario: API forbidden is an error state

- GIVEN a staff page whose query returns `403`
- WHEN the page renders
- THEN a forbidden error with retry SHALL be shown
- AND no privileged data SHALL appear

#### Scenario: Empty data is distinct from errors

- GIVEN a successful query returning zero items
- WHEN the page renders
- THEN the empty state SHALL be shown
- AND it SHALL NOT be presented as a permission failure
