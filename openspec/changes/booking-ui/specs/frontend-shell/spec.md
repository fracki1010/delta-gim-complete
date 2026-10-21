# Delta for frontend-shell

## MODIFIED Requirements

### Requirement: Role-Gated Routing Skeleton

The frontend SHALL define its routing table with React Router 8 and layouts gating routes by access level: public, guest-only, and role-restricted. Guards MUST distinguish loading, authenticated, and unauthenticated states so bootstrap never causes a flash redirect, and authenticated users MUST be redirected away from the login page. The `/member` area MUST render the booking screen at its index route, a Mis Clases route, and Coach/Ayuda destinations, all inside the member layout and behind the member guard. Member route modules MUST remain lazily loaded.

(Previously: the `/member` index rendered a placeholder page and no booking or Mis Clases routes existed.)

#### Scenario: Routes render within their layout

- GIVEN the route table
- WHEN a mapped route is visited
- THEN the route SHALL render inside its assigned layout

#### Scenario: Restricted route blocks an unauthorized role

- GIVEN a role-restricted route
- WHEN the current role does not satisfy it
- THEN protected content SHALL NOT render
- AND a fallback or redirect SHALL be shown

#### Scenario: Bootstrap loading defers the guard decision

- GIVEN auth state is loading
- WHEN a guarded route is visited
- THEN a loading state SHALL render
- AND no redirect SHALL occur yet

#### Scenario: Member routes resolve to booking surfaces

- GIVEN an authenticated member
- WHEN they visit the member index or Mis Clases route
- THEN the booking screen or Mis Clases view SHALL render inside the member layout

#### Scenario: Guest cannot reach booking

- GIVEN an unauthenticated visitor
- WHEN they request a member route
- THEN booking content SHALL NOT render
- AND the existing login redirect SHALL apply

## ADDED Requirements

### Requirement: Member App Shell Chrome

The member layout SHALL own the app bar and bottom navigation for every member route. The app bar MUST show the product identity, the authenticated user's avatar menu, and a subtitle derived from the active member route. The bottom navigation MUST expose Reservar, Mis Clases, Coach, and Ayuda, MUST mark the active destination, and MUST remain mounted without remounting across member route changes. Coach and Ayuda MAY render placeholder content. The chrome SHALL use the existing theme tokens and typography; no additional design system SHALL be introduced.

#### Scenario: Chrome persists across member routes

- GIVEN a member on Reservar
- WHEN they navigate to Mis Clases
- THEN the same header and bottom navigation SHALL remain mounted
- AND the active destination SHALL be Mis Clases

#### Scenario: Header reflects the active route

- GIVEN a member on a member route
- WHEN the layout renders
- THEN the app bar subtitle SHALL match that route's destination

#### Scenario: Coach and Ayuda destinations exist

- GIVEN the member bottom navigation
- WHEN the member selects Coach or Ayuda
- THEN the destination SHALL render inside the member layout
- AND it MAY contain placeholder content
