# access-control Specification

## Requirements

### Requirement: Token-Derived Request Context

The backend MUST derive tenant, actor, and role exclusively from the verified access token. Request headers such as `x-tenant-id` MUST be ignored for identity and tenant resolution.

#### Scenario: Context comes from the token

- GIVEN a valid access token carrying tenant, actor, and role
- WHEN a protected request is handled
- THEN `req.context` SHALL contain those token values

#### Scenario: Spoofed tenant header is ignored

- GIVEN a valid token for tenant A and a request header `x-tenant-id: B`
- WHEN the request is handled
- THEN the effective tenant SHALL remain A

### Requirement: Authentication Enforcement

Routes declared as protected MUST require a valid, unexpired access token. Missing, malformed, or expired credentials MUST yield `401` before the controller executes.

#### Scenario: Missing credentials rejected

- GIVEN a protected route
- WHEN the request has no access cookie
- THEN the response SHALL be `401`
- AND the controller SHALL NOT execute

#### Scenario: Expired token rejected

- GIVEN a protected route and an expired access token
- WHEN the request arrives
- THEN the response SHALL be `401`

### Requirement: Role-Based Access Control

The backend SHALL enforce route role requirements against the roles in the token. Roles are `member`, `reception`, `coach`, `admin`, and `super_admin`. An authenticated actor lacking a required role MUST receive `403`. `super_admin` SHALL satisfy any tenant role gate.

#### Scenario: Allowed role reaches the handler

- GIVEN a route requiring `admin` and an actor with `admin`
- WHEN the request arrives
- THEN the handler SHALL execute

#### Scenario: Wrong role is forbidden

- GIVEN a route requiring `admin` and an authenticated `member`
- WHEN the request arrives
- THEN the response SHALL be `403`
- AND the handler SHALL NOT execute

#### Scenario: super_admin satisfies tenant gates

- GIVEN a route gated to a tenant role
- WHEN an actor with `super_admin` requests it
- THEN access SHALL be granted

### Requirement: Tenant Isolation

Tenant-scoped reads and writes MUST be filtered by the token-derived `tenantId`. Actors without a tenant MUST NOT access tenant-scoped data. Tenant role-gate authorization failures MUST use `403`; missing or invalid credentials MUST use `401`; cross-tenant resource access MUST use `404` to avoid resource-existence enumeration across tenants.

#### Scenario: Cross-tenant access blocked

- GIVEN an actor in tenant A
- WHEN they request a resource belonging to tenant B
- THEN the response SHALL be `404`
- AND the tenant B resource SHALL remain unchanged

#### Scenario: Tenantless actor blocked

- GIVEN an authenticated actor with no `tenantId`
- WHEN they request tenant-scoped data
- THEN the response SHALL be `403`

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
