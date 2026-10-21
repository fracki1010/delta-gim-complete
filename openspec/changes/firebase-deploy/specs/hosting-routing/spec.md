# Delta for hosting-routing

## ADDED Requirements

### Requirement: SPA Hosting Root and Fallback

Hosting SHALL serve the static output of the frontend build (`delta-gim-front-end/dist`). Every request not matched by a static asset or the API rewrite MUST return `index.html` with status `200`, so client-side routes resolve on deep links.

#### Scenario: Deep link served by fallback

- GIVEN a production build published to Hosting
- WHEN `/login` is requested directly
- THEN Hosting SHALL return `index.html` with `200`
- AND the client router SHALL render the login route

#### Scenario: Static asset preferred over fallback

- GIVEN an emitted file under `/assets/`
- WHEN it is requested
- THEN Hosting SHALL return that file, not `index.html`

### Requirement: API Rewrite to the Cloud Run Backend

Hosting SHALL rewrite `/api/**` to the Cloud Run backend service with the path forwarded intact, preserving the prefix. The rewrite MUST take precedence over the SPA fallback, so any unmatched API path returns the backend's JSON error rather than the SPA document.

#### Scenario: Proxied request reaches the backend

- GIVEN an unauthenticated request through Hosting
- WHEN `/api/auth/me` is requested
- THEN the response SHALL be the backend's JSON `401`

#### Scenario: Unknown API path stays JSON

- GIVEN a path under `/api` with no backend route
- WHEN it is requested through Hosting
- THEN the response SHALL be the backend's JSON `404`
- AND SHALL NOT be `index.html`

#### Scenario: Prefix is not stripped

- GIVEN the `/api/**` rewrite
- WHEN `/api/auth/me` is forwarded
- THEN the backend SHALL receive `/api/auth/me`

### Requirement: Cache Policy

Hashed build assets MUST be served with a long-lived immutable cache directive, and `index.html` MUST be served with `no-cache` so a new release is picked up immediately.

#### Scenario: Hashed assets are immutable

- GIVEN a request for a hashed asset under `/assets/`
- WHEN Hosting responds
- THEN `Cache-Control` SHALL be `public, max-age=31536000, immutable`

#### Scenario: Document revalidates every load

- GIVEN a request for `index.html`
- WHEN Hosting responds
- THEN `Cache-Control` SHALL prevent a stale document from being served

### Requirement: Deployable Project Binding

The repository MUST NOT hardcode a Firebase project ID. `.firebaserc` SHALL ship a non-resolving placeholder, and the operator MUST bind a real project with `firebase use --add` before deploying.

#### Scenario: Deploy requires explicit binding

- GIVEN the repository default configuration
- WHEN a deploy runs without an added project
- THEN it SHALL fail rather than target an unrelated project

#### Scenario: Binding overrides the placeholder

- GIVEN an operator runs `firebase use --add` for a real project
- WHEN Hosting deploys
- THEN that project SHALL receive the assets and rewrite configuration
