# Delta for frontend-shell

## MODIFIED Requirements

### Requirement: Role-Gated Routing Skeleton

The frontend SHALL define its routing table with React Router 8 and layouts gating routes by access level: public, guest-only, and role-restricted. Guards MUST distinguish loading, authenticated, and unauthenticated states so bootstrap never causes a flash redirect, and authenticated users MUST be redirected away from the login page.

(Previously: guards only checked roles from a static provider and had no loading or guest-guard state.)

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

### Requirement: Base API Client

The frontend SHALL provide a base API client reading its base URL from environment configuration, sending JSON and cookies (`credentials: 'include'`), normalizing non-success responses into thrown errors, attaching the CSRF header on mutations, and retrying once after a successful refresh on `401`.

(Previously: the client sent JSON only, without credentials, CSRF handling, or refresh-on-401.)

#### Scenario: Successful request returns parsed data

- GIVEN a reachable API endpoint
- WHEN the client calls it
- THEN the parsed JSON response SHALL be returned

#### Scenario: Non-success response becomes an error

- GIVEN an endpoint returning a non-2xx status
- WHEN the client calls it
- THEN a normalized error SHALL be thrown

#### Scenario: Base URL resolves from environment

- GIVEN `VITE_API_URL` is defined for production
- WHEN the client issues a request
- THEN the configured base URL SHALL be used
- AND development SHALL fall back to a proxied relative path

#### Scenario: Unauthorized triggers one refresh and retry

- GIVEN an expired access cookie and a valid refresh cookie
- WHEN a request returns `401`
- THEN the client SHALL refresh once and retry once
- AND if the refresh fails it SHALL surface an auth-expired error

## ADDED Requirements

### Requirement: Auth State Provision

The frontend SHALL provide an auth provider bootstrapping from `GET /auth/me`, exposing the user, loading state, `login(idToken)`, and `logout()`, treating a `401` bootstrap as unauthenticated. User data MUST include id, email, display name, avatar, roles (including `super_admin`), tenant, and status.

#### Scenario: Session bootstraps from the server

- GIVEN a valid session cookie
- WHEN the app mounts
- THEN the provider SHALL populate the user from `/auth/me`

#### Scenario: No session yields guest state

- GIVEN `/auth/me` returns `401`
- WHEN the app mounts
- THEN the provider SHALL expose an unauthenticated state
- AND protected routes SHALL redirect

### Requirement: Google Login Entry

The login page SHALL render a Google Identity Services button using `VITE_GOOGLE_CLIENT_ID`, submit the credential to `POST /auth/google`, and on success redirect to the role home. Pending or disabled accounts MUST show a clear non-session message.

#### Scenario: Google credential starts a session

- GIVEN the Google button returns a credential
- WHEN login completes
- THEN the user SHALL be authenticated and redirected by role

#### Scenario: Pending account is informed

- GIVEN the backend reports a pending account
- WHEN login returns
- THEN the page SHALL show an approval-pending message
- AND the user SHALL remain unauthenticated

### Requirement: Logout Affordance

Authenticated layouts SHALL expose a logout action calling `POST /auth/logout`, clearing client auth state, and redirecting to `/login`.

#### Scenario: Logout ends the session

- GIVEN an authenticated user
- WHEN they activate logout
- THEN logout SHALL be called
- AND auth state SHALL be cleared and `/login` shown
