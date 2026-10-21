# Delta for backend-runtime

## MODIFIED Requirements

### Requirement: Fail-Fast Environment Configuration

The backend SHALL validate environment variables with zod at boot into a typed config. Required keys: `MONGODB_URI`, `PORT`, `NODE_ENV`, `CORS_ORIGIN`, `GOOGLE_CLIENT_ID`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL`, `COOKIE_SECURE`, and `SUPER_ADMIN_EMAILS`; `COOKIE_DOMAIN` and a bootstrap default tenant MAY be optional. Missing or invalid values MUST exit non-zero with a descriptive message before the server listens, and secrets MUST NOT be logged.

(Previously: only `MONGODB_URI`, `PORT`, `NODE_ENV`, and `CORS_ORIGIN` were required.)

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

The backend SHALL expose an Express 5 app of feature modules (`routes → controller → service → model`) with a middleware pipeline, mounted feature routers, and a structured JSON `404` for unmapped routes. The pipeline MUST include cookie parsing, CORS allowing the configured origin with credentials, authentication context, CSRF protection for state-changing requests, and a mounted `/auth` router.

(Previously: the pipeline had no cookie parser, CORS credentials were off, and no auth router or CSRF middleware existed.)

#### Scenario: Application composes routers and middleware

- GIVEN the application factory
- WHEN the app is built
- THEN configured middleware and feature routers SHALL be registered

#### Scenario: Credentialed CORS is enabled

- GIVEN the configured `CORS_ORIGIN`
- WHEN a browser request includes credentials
- THEN the response SHALL allow that origin with credentials

#### Scenario: Auth routes are mounted

- GIVEN the built application
- WHEN `/auth/google`, `/auth/me`, `/auth/refresh`, or `/auth/logout` is requested
- THEN the auth router SHALL handle it

### Requirement: Tenant, Role, and Auth-Ready Contracts

The backend SHALL provide a request context carrying tenant, actor, and role derived from a verified access token, a role enumeration (`member`, `reception`, `coach`, `admin`, `super_admin`), and route-level role requirements that are ENFORCED. Unverified identity claims, including `x-tenant-id`, MUST NOT populate the context.

(Previously: contracts were declared but tenant trust came from `x-tenant-id` and role enforcement was out of scope.)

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

## ADDED Requirements

### Requirement: Node Runtime Floor

The repository SHALL require Node.js `>=22` in the root `engines` field to support `google-auth-library@11`, and installation SHOULD warn or fail on lower versions.

#### Scenario: Engine floor is declared

- GIVEN the root `package.json`
- WHEN dependencies are installed
- THEN `engines.node` SHALL be `>=22`
