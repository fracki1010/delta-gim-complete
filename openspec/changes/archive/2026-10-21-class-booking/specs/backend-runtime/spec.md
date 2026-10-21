# Delta for backend-runtime

## ADDED Requirements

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

## MODIFIED Requirements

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
