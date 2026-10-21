# Delta for frontend-shell

## ADDED Requirements

### Requirement: Staff Route Tree

The frontend SHALL mount a staff route tree under `/staff` behind the staff role union (`reception`, `coach`, `admin`, with `super_admin` satisfying any gate). The tree SHALL include an index redirect plus Desk, Schedule, My sessions, Activities, and Team destinations, each lazily loaded and each repeating its own role gate. The member area MUST remain independently guarded, and a user holding both `member` and a staff role SHALL reach both trees.

#### Scenario: Staff routes render inside the staff layout

- GIVEN the route table
- WHEN a staff destination is visited
- THEN it SHALL render inside the staff layout

#### Scenario: Nested gate blocks a forbidden destination

- GIVEN an authenticated `coach`
- WHEN they open the admin Activities route
- THEN the route SHALL NOT render
- AND a permitted staff destination SHALL be shown

#### Scenario: Guest is sent to login

- GIVEN an unauthenticated visitor
- WHEN they request a staff route
- THEN the login redirect SHALL apply

#### Scenario: Member tree is unaffected

- GIVEN an authenticated `member` without staff roles
- WHEN they visit `/member`
- THEN the member layout and routes SHALL render as before

### Requirement: Staff Shell Chrome

The staff layout SHALL own the app bar and navigation drawer for every staff route. The app bar MUST show product identity, the authenticated user's avatar menu, and a subtitle derived from the active staff destination. The navigation MUST be filtered by role, MUST mark the active destination, and MUST remain mounted across staff route changes. The chrome SHALL use the existing theme tokens and typography; no additional design system SHALL be introduced.

#### Scenario: Chrome persists across staff routes

- GIVEN a staff user on Schedule
- WHEN they navigate to Activities
- THEN the same header and drawer SHALL remain mounted
- AND the active destination SHALL be Activities

#### Scenario: Header reflects the active route

- GIVEN a staff user on a staff route
- WHEN the layout renders
- THEN the app bar subtitle SHALL match that destination

#### Scenario: Role filtering governs navigation

- GIVEN a `reception` user
- WHEN the drawer renders
- THEN only reception-permitted destinations SHALL be listed
