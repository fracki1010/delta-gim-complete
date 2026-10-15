# Delta for backend-runtime

## ADDED Requirements

### Requirement: Fail-Fast Environment Configuration

The backend SHALL validate environment variables with zod at boot into a typed config. Required keys: `MONGODB_URI`, `PORT`, `NODE_ENV`, `CORS_ORIGIN`. Missing or invalid values MUST exit non-zero with a descriptive message before the server listens.

#### Scenario: Valid environment loads typed config

- GIVEN required keys present and well-typed
- WHEN the backend boots
- THEN a typed config object SHALL be available

#### Scenario: Missing or invalid key fails fast

- GIVEN a required key absent or mistyped
- WHEN the backend boots
- THEN the process SHALL exit non-zero
- AND the message SHALL name the offending key

### Requirement: Feature-Module Express Application

The backend SHALL expose an Express 5 app of feature modules (`routes → controller → service → model`) with a middleware pipeline, mounted feature routers, and a structured JSON `404` for unmapped routes.

#### Scenario: Application composes routers and middleware

- GIVEN the application factory
- WHEN the app is built
- THEN configured middleware and feature routers SHALL be registered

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

The backend SHALL expose `GET /health` returning JSON with overall status and database readiness.

#### Scenario: Health reflects dependency readiness

- GIVEN the database connection state
- WHEN `GET /health` is called
- THEN the response SHALL report overall status and database readiness

### Requirement: Tenant, Role, and Auth-Ready Contracts

The scaffold SHALL define extension points for multi-tenancy, RBAC, and Google-OAuth-ready auth without implementing flows: a request context with tenant, actor, and role, a role enumeration, and a route-level role-requirement contract.

#### Scenario: A route can declare a required role

- GIVEN the role contract and a request context
- WHEN a request carries tenant, actor, and role
- THEN the context SHALL expose them and a route SHALL declare a required role
- AND enforcement SHALL remain out of scope
