# backend-runtime Specification

## Requirements

### Requirement: Fail-Fast Environment Configuration

The backend SHALL validate environment variables with zod at boot into a typed config. Required keys: `MONGODB_URI`, `PORT`, `NODE_ENV`, `CORS_ORIGIN`, `GOOGLE_CLIENT_ID`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL`, `COOKIE_SECURE`, and `SUPER_ADMIN_EMAILS`; `COOKIE_DOMAIN` and a bootstrap default tenant MAY be optional. Missing or invalid values MUST exit non-zero with a descriptive message before the server listens, and secrets MUST NOT be logged.

#### Scenario: Valid environment loads typed config

- GIVEN required keys present and well-typed
- WHEN the backend boots
- THEN a typed config object SHALL be available

#### Scenario: Missing or invalid key fails fast

- GIVEN a required key absent or mistyped
- WHEN the backend boots
- THEN the process SHALL exit non-zero
- AND the message SHALL name the offending key

#### Scenario: Secrets stay out of logs

- GIVEN a config containing JWT secrets
- WHEN startup logging occurs
- THEN no secret value SHALL appear in output

### Requirement: Feature-Module Express Application

The backend SHALL expose an Express 5 app of feature modules (`routes → controller → service → model`) with a middleware pipeline, mounted feature routers, and a structured JSON `404` for unmapped routes. The pipeline MUST include cookie parsing, CORS allowing the configured origin with credentials, authentication context, CSRF protection for state-changing requests, and mounted auth and invitation routers. All feature routers MUST be mounted exactly once under a configurable API base path (`API_BASE_PATH`) that defaults to `/api`, and an empty prefix MUST be supported for local development where the dev proxy strips `/api`. No route MAY be mounted twice to compensate for the prefix. The activity, session, booking, and waitlist routers SHALL be mounted on the same single API router as the existing feature routers, and MUST NOT be mounted at the server root.

(Previously: only the auth and invitation routers were mounted on the single feature router.)

#### Scenario: Application composes routers and middleware

- GIVEN the application factory
- WHEN the app is built
- THEN configured middleware and feature routers SHALL be registered

#### Scenario: Credentialed CORS is enabled

- GIVEN the configured `CORS_ORIGIN`
- WHEN a browser request includes credentials
- THEN the response SHALL allow that origin with credentials

#### Scenario: Auth routes are mounted under the default prefix

- GIVEN the default API base path
- WHEN `/api/auth/google`, `/api/auth/me`, `/api/auth/refresh`, or `/api/auth/logout` is requested
- THEN the auth router SHALL handle it

#### Scenario: Empty prefix serves proxy-stripped routes

- GIVEN an empty API base path for local development
- WHEN the stripped path `/auth/me` is requested
- THEN the auth router SHALL handle it

#### Scenario: Routes respond only through the configured prefix

- GIVEN a configured API base path of `/api`
- WHEN the same feature path is requested without the prefix
- THEN the response SHALL be the structured `404`
- AND exactly one mount SHALL handle the prefixed path

#### Scenario: Class booking routers use the same prefix

- GIVEN the default API base path
- WHEN `/api/activities`, `/api/sessions`, `/api/bookings/me`, or `/api/waitlist/me` is requested
- THEN the matching feature router SHALL handle it
- AND the same paths without `/api` SHALL return the structured `404`

### Requirement: Route-Boundary Validation

The backend SHALL validate request input with zod schemas via shared middleware. Invalid input MUST be rejected `400` before reaching the controller.

#### Scenario: Valid input reaches the controller

- GIVEN a route with a validation schema
- WHEN a well-formed request arrives
- THEN validated typed data SHALL reach the controller

#### Scenario: Invalid input is rejected

- GIVEN a route with a validation schema
- WHEN a malformed request arrives
- THEN the response SHALL be `400` describing the failure

### Requirement: Centralized Error Handling

The backend SHALL define an `AppError` (HTTP status + code) and one error middleware returning `{ error: { code, message, details? } }`. Async errors MUST propagate without wrappers; unhandled errors MUST return a generic `500` without leaking internals.

#### Scenario: AppError maps to its status and code

- GIVEN a handler throwing an `AppError`
- WHEN the middleware handles it
- THEN the response SHALL use the error's status and code

#### Scenario: Async rejection handled natively

- GIVEN a handler returning a rejected promise on Express 5
- WHEN the rejection occurs
- THEN the middleware SHALL handle it without a wrapper

#### Scenario: Unexpected error stays opaque

- GIVEN an unforeseen thrown error
- WHEN the middleware responds
- THEN the response SHALL be `500` with a generic message

### Requirement: MongoDB Connection Lifecycle

The backend SHALL connect to MongoDB via Mongoose using the validated URI before serving, and close the connection on shutdown. Logging MUST NOT reveal the URI or credentials.

#### Scenario: Connect before serving

- GIVEN reachable MongoDB and valid config
- WHEN the backend starts
- THEN the connection SHALL be established before listening

#### Scenario: Connection failure surfaces

- GIVEN an unreachable MongoDB
- WHEN the backend starts
- THEN the process SHALL exit non-zero

#### Scenario: Credentials are never logged

- GIVEN a URI containing credentials
- WHEN connection status is logged
- THEN the output SHALL NOT contain the URI or credentials

### Requirement: Health Endpoint

The backend SHALL expose `GET /health` returning JSON with overall status and database readiness, and `GET /ready` returning `200` only when its dependencies are ready and a non-2xx status otherwise. Both endpoints MUST be served at the server root, outside the configurable API base path, so platform probes do not depend on that prefix.

#### Scenario: Health reflects dependency readiness

- GIVEN the database connection state
- WHEN `GET /health` is called
- THEN the response SHALL report overall status and database readiness

#### Scenario: Readiness fails while a dependency is down

- GIVEN the database is not ready
- WHEN `GET /ready` is called
- THEN the response SHALL be a non-2xx status

#### Scenario: Probes are independent of the API prefix

- GIVEN a non-empty API base path
- WHEN `/health` or `/ready` is requested at the root
- THEN the endpoint SHALL respond without requiring the prefix

### Requirement: Tenant, Role, and Auth-Ready Contracts

The backend SHALL provide a request context carrying tenant, actor, and role derived from a verified access token, a role enumeration (`member`, `reception`, `coach`, `admin`, `super_admin`), and route-level role requirements that are ENFORCED. Unverified identity claims, including `x-tenant-id`, MUST NOT populate the context. Every class-booking route MUST declare authentication, a tenant requirement, and its role gate before the controller, matching the role rules published with each capability spec; member-scoped booking and waitlist routes MUST derive the acting user from the verified token.

(Previously: role gates were enforced generically, with no class-booking route wiring or token-derived actor rule for bookings.)

#### Scenario: A route can declare a required role

- GIVEN the role enumeration and the token-derived context
- WHEN a request carries a verified tenant, actor, and role
- THEN the context SHALL expose them
- AND a route SHALL declare and enforce a required role

#### Scenario: Untrusted headers cannot set context

- GIVEN a request with `x-tenant-id` but no verified token
- WHEN it reaches the context middleware
- THEN the context SHALL NOT adopt the header value
- AND access SHALL be treated as unauthenticated

#### Scenario: Class booking gates are enforced before controllers

- GIVEN a member calling `POST /api/activities` or `GET /api/sessions/:id/bookings`
- WHEN the request reaches the router
- THEN the response SHALL be `403`
- AND the controller and service SHALL NOT execute

### Requirement: Node Runtime Floor

The repository SHALL require Node.js `>=22` in the root `engines` field to support `google-auth-library@11`, and installation SHOULD warn or fail on lower versions.

#### Scenario: Engine floor is declared

- GIVEN the root `package.json`
- WHEN dependencies are installed
- THEN `engines.node` SHALL be `>=22`

### Requirement: Class Booking Persistence and Indexes

The backend SHALL add four tenant-scoped collections — activities, sessions, bookings, and waitlist entries — each carrying `tenantId`, declared in its Mongoose schema with the indexes required for agenda reads, roster reads, and FIFO scans. The following uniqueness constraints MUST be enforced by indexes: a session occurrence is unique per `(tenantId, activityId, coachId, startAt)`; a booking is unique per `(sessionId, userId)`; a waitlist entry is unique per `(sessionId, userId)` among entries whose `status` is `waiting`. Read indexes MUST include `(tenantId, startAt)` and `(tenantId, status, startAt)` for sessions, `(tenantId, userId, status, createdAt)` for member lists, and `(tenantId, sessionId, status, joinedAt, _id)` for waitlist ordering.

#### Scenario: Duplicate booking insert is rejected

- GIVEN an existing booking for a session and member
- WHEN a second document with the same pair is inserted
- THEN MongoDB SHALL reject it with a duplicate-key error
- AND the service SHALL surface `409 ALREADY_BOOKED`

#### Scenario: Only one active waitlist entry is allowed

- GIVEN a member with a `waiting` entry
- WHEN a second `waiting` document for the same session and member is inserted
- THEN the partial unique index SHALL reject it
- AND a later entry after the first is `cancelled` SHALL be accepted

#### Scenario: Indexes are declared with the schemas

- GIVEN the four models are loaded
- WHEN their indexes are inspected
- THEN every index listed above SHALL be present

### Requirement: Timezone Library Dependency

The backend SHALL declare `luxon` as a runtime dependency and MUST use it for IANA-aware date arithmetic. Manual offset computation and ad-hoc `Intl` offset math MUST NOT be used for schedule generation or instant derivation.

#### Scenario: Dependency is installed and importable

- GIVEN a clean install of the backend package
- WHEN the scheduling module loads
- THEN `luxon` SHALL resolve without error
- AND the lockfile SHALL pin a single version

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
