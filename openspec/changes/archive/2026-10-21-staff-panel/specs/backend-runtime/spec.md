# Delta for backend-runtime

## ADDED Requirements

### Requirement: Attendance Window Configuration

The backend configuration SHALL accept an optional non-negative integer `ATTENDANCE_WINDOW_MINUTES` that defaults to `30` and defines how many minutes before a session's `startAt` staff may mark attendance. A value of `0` SHALL disable pre-start attendance. When the key is present but not a non-negative integer, boot MUST fail non-zero with a message naming the key.

#### Scenario: Window defaults to thirty

- GIVEN `ATTENDANCE_WINDOW_MINUTES` is absent
- WHEN the backend boots
- THEN the typed config SHALL expose `30`

#### Scenario: Window is overridable

- GIVEN `ATTENDANCE_WINDOW_MINUTES=45`
- WHEN the backend boots
- THEN the typed config SHALL expose `45`

#### Scenario: Invalid window fails fast

- GIVEN `ATTENDANCE_WINDOW_MINUTES=-5` or `"soon"`
- WHEN the backend boots
- THEN the process SHALL exit non-zero
- AND the message SHALL name the key

### Requirement: Staff User Directory

The backend SHALL expose `GET /users` to `reception`, `coach`, `admin`, and `super_admin` only. The endpoint MUST require a tenant, MUST filter results by the token-derived `tenantId`, and MUST support an optional case-insensitive `search` over name and email plus an optional `roles` filter. It MUST bound the number of returned users and MUST return only identity fields (identifier, name, email, roles, status). Credentials, tokens, and Google subject identifiers MUST NOT be returned. A `member` MUST receive `403`, and a tenantless actor MUST receive `403`.

#### Scenario: Reception searches members

- GIVEN tenant members whose names match a query
- WHEN a `reception` actor calls `GET /users?search=<q>&roles=member`
- THEN matching members SHALL be returned with name and email

#### Scenario: Admin lists the current team

- GIVEN active staff in the tenant
- WHEN an `admin` calls `GET /users?roles=reception,coach,admin`
- THEN each staff member SHALL be returned with their roles and status

#### Scenario: Member is forbidden

- GIVEN an authenticated `member`
- WHEN they call `GET /users`
- THEN the response SHALL be `403`

#### Scenario: Results are tenant-scoped

- GIVEN users in another tenant matching the query
- WHEN a tenant actor calls `GET /users`
- THEN no foreign-tenant user SHALL be returned

#### Scenario: Secrets are not exposed

- GIVEN any successful response
- WHEN the payload is inspected
- THEN no credential, token, or Google subject identifier SHALL appear

### Requirement: User Router Mounting

The users router SHALL be mounted exactly once under the configured `API_BASE_PATH` alongside the other feature routers and MUST NOT be mounted at the server root. The same path without the configured prefix MUST return the structured `404`.

#### Scenario: Users route uses the configured prefix

- GIVEN the default API base path `/api`
- WHEN `/api/users` is requested
- THEN the users router SHALL handle it
- AND `/users` SHALL return the structured `404`

### Requirement: Roster Member Enrichment

Session roster and waitlist reads SHALL include, for each entry, a member summary containing identifier, name, and email resolved within the token-derived tenant. Enrichment MUST NOT change FIFO ordering, derived positions, or booking status values. An entry whose user is missing or belongs to another tenant MUST remain readable with a null member summary and MUST NOT expose foreign-tenant data.

#### Scenario: Roster includes member identity

- GIVEN a session with booked members in the tenant
- WHEN staff read the roster
- THEN each entry SHALL include the member's name and email

#### Scenario: Waitlist keeps order and identity

- GIVEN several waiting members
- WHEN staff read the waitlist
- THEN entries SHALL keep FIFO positions
- AND each SHALL include the member's name and email

#### Scenario: Unresolvable member is not leaked

- GIVEN an entry whose user cannot be resolved in the tenant
- WHEN the roster is read
- THEN the entry SHALL remain readable with a null member summary
- AND no foreign-tenant data SHALL appear
