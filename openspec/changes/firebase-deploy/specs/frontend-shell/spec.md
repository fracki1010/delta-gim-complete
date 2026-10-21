# Delta for frontend-shell

## MODIFIED Requirements

### Requirement: Base API Client

The frontend SHALL provide a base API client reading its base URL from environment configuration, sending JSON and cookies (`credentials: 'include'`), normalizing non-success responses into thrown errors, attaching the CSRF header on mutations, and retrying once after a successful refresh on `401`. In a production build the base URL MUST resolve to the same-origin `/api` path so requests travel through the Hosting rewrite as first-party traffic and existing `SameSite=Lax` cookies stay valid. No absolute cross-origin API origin MAY be required for a production build.

(Previously: production read an absolute API origin from `VITE_API_URL`, which would have made cookies cross-site.)

#### Scenario: Successful request returns parsed data

- GIVEN a reachable API endpoint
- WHEN the client calls it
- THEN the parsed JSON response SHALL be returned

#### Scenario: Non-success response becomes an error

- GIVEN an endpoint returning a non-2xx status
- WHEN the client calls it
- THEN a normalized error SHALL be thrown

#### Scenario: Production base resolves to same-origin

- GIVEN a production build served by Hosting
- WHEN the client issues a request
- THEN it SHALL target the same-origin `/api` prefix
- AND no absolute cross-origin host SHALL be required

#### Scenario: Development falls back to the proxied path

- GIVEN the development server
- WHEN the client issues a request
- THEN it SHALL use the relative `/api` path handled by the Vite proxy

#### Scenario: Explicit override for non-default environments

- GIVEN `VITE_API_URL` is defined
- WHEN the client issues a request
- THEN that base SHALL take precedence over the same-origin default

#### Scenario: Unauthorized triggers one refresh and retry

- GIVEN an expired access cookie and a valid refresh cookie
- WHEN a request returns `401`
- THEN the client SHALL refresh once and retry once
- AND if the refresh fails it SHALL surface an auth-expired error

## ADDED Requirements

### Requirement: Route-Level Code Splitting and Chunk Budget

The frontend SHALL load route components lazily and render a Suspense fallback while a route chunk is loading. Third-party dependencies MUST be grouped into vendor chunks separate from application code, and no emitted JavaScript chunk SHALL exceed 500 kB uncompressed.

#### Scenario: Initial load fetches only the shell

- GIVEN a production build
- WHEN the first route renders
- THEN only the entry, shell, and current-route chunks SHALL be loaded
- AND chunks for other routes SHALL remain unfetched

#### Scenario: Loading a route chunk does not flash a redirect

- GIVEN an authenticated user navigating to a guarded route
- WHEN its chunk is still loading
- THEN the Suspense fallback SHALL render
- AND no redirect SHALL occur while auth state is still loading

#### Scenario: Build respects the chunk budget

- GIVEN the production build output
- WHEN emitted JavaScript chunks are measured
- THEN every chunk SHALL be 500 kB or smaller
- AND the previously oversized single chunk SHALL no longer exist

#### Scenario: Vendor chunks stay stable across route changes

- GIVEN a change confined to one route module
- WHEN the build runs again
- THEN the vendor chunk SHALL be reused by multiple routes
- AND its content hash SHALL remain unchanged
