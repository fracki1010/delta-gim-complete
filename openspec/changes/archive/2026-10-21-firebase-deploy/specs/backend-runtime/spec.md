# Delta for backend-runtime

## MODIFIED Requirements

### Requirement: Feature-Module Express Application

The backend SHALL expose an Express 5 app of feature modules (`routes → controller → service → model`) with a middleware pipeline, mounted feature routers, and a structured JSON `404` for unmapped routes. The pipeline MUST include cookie parsing, CORS allowing the configured origin with credentials, authentication context, CSRF protection for state-changing requests, and mounted auth and invitation routers. All feature routers MUST be mounted exactly once under a configurable API base path (`API_BASE_PATH`) that defaults to `/api`, and an empty prefix MUST be supported for local development where the dev proxy strips `/api`. No route MAY be mounted twice to compensate for the prefix.

(Previously: routers were mounted once at the server root with no configurable prefix.)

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

### Requirement: Health Endpoint

The backend SHALL expose `GET /health` returning JSON with overall status and database readiness, and `GET /ready` returning `200` only when its dependencies are ready and a non-2xx status otherwise. Both endpoints MUST be served at the server root, outside the configurable API base path, so platform probes do not depend on that prefix.

(Previously: `/health` was the only probe endpoint and root mounting was implicit.)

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
