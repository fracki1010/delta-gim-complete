# Delta for google-authentication

## ADDED Requirements

### Requirement: Google ID Token Verification

The backend MUST verify a Google Identity Services `id_token` server-side before establishing any session. Verification MUST validate signature, issuer, expiry, and audience equal to the configured `GOOGLE_CLIENT_ID`. No Google client secret is used or exposed to the frontend. Automated tests MUST stub verification and MUST NOT call Google; the real credential SHALL come from environment configuration.

#### Scenario: Valid identity token is accepted

- GIVEN verification is stubbed to return a verified identity
- WHEN `POST /auth/google` receives that `id_token`
- THEN the request SHALL proceed to provisioning and session issuance

#### Scenario: Invalid or misconfigured token is rejected

- GIVEN an expired or invalid token, or wrong audience
- WHEN `POST /auth/google` receives it
- THEN the response SHALL be `401`
- AND no session cookies SHALL be issued

#### Scenario: Tests never reach Google

- GIVEN no real Client ID
- WHEN authentication tests run
- THEN verification SHALL be stubbed with no external Google call

### Requirement: Session Issuance

After authentication the backend SHALL issue a short-lived access JWT and a refresh token signed with `jose` ONLY as `httpOnly`, `Secure` (except local development), `SameSite=Lax` cookies. Tokens MUST NOT appear in the response body or browser storage.

#### Scenario: Session cookies set on login

- GIVEN a successfully authenticated identity
- WHEN the login response is returned
- THEN access and refresh cookies SHALL be set with the required flags
- AND the body SHALL NOT contain either token

#### Scenario: Access token expires

- GIVEN an access token past its TTL
- WHEN a protected request presents it
- THEN the response SHALL be `401`

### Requirement: Rotating Refresh and Refresh Endpoint

`POST /auth/refresh` MUST accept a valid refresh cookie, issue a new access token, rotate the refresh token (revoking the presented one), and persist only hashes. A previously rotated or revoked refresh token MUST be rejected.

#### Scenario: Refresh rotates the token

- GIVEN a valid, unrevoked refresh cookie
- WHEN `POST /auth/refresh` is called
- THEN a new access token SHALL be issued
- AND a new refresh cookie SHALL replace the old one
- AND the previous refresh token SHALL be revoked

#### Scenario: Reused refresh token is rejected

- GIVEN a refresh token already rotated or revoked
- WHEN it is presented to `/auth/refresh`
- THEN the response SHALL be `401`
- AND no new session SHALL be issued

### Requirement: Logout and Revocation

`POST /auth/logout` MUST revoke the session's refresh token and clear both cookies. Logout SHALL be idempotent and MUST NOT fail for an already-cleared session.

#### Scenario: Logout revokes and clears

- GIVEN an authenticated session
- WHEN `POST /auth/logout` is called
- THEN the refresh record SHALL be revoked
- AND both cookies SHALL be cleared

### Requirement: CSRF Defence

State-changing requests MUST be protected by `SameSite=Lax` cookies, an allowed `Origin`/`Referer` check, and a double-submit CSRF token (readable cookie plus matching `X-CSRF-Token` header). Failure MUST yield `403` without state change.

#### Scenario: Missing CSRF token blocks a mutation

- GIVEN an authenticated session
- WHEN a state-changing request omits `X-CSRF-Token`
- THEN the response SHALL be `403`
- AND the state SHALL NOT change

#### Scenario: Disallowed origin blocks a mutation

- GIVEN a request whose `Origin` is not the configured `CORS_ORIGIN`
- WHEN it attempts a state-changing call
- THEN the response SHALL be `403`

### Requirement: Current Identity Endpoint

`GET /auth/me` MUST return the actor's id, email, display name, avatar, roles, tenant, and status from the verified access token.

#### Scenario: Authenticated actor is returned

- GIVEN a valid access cookie
- WHEN `GET /auth/me` is called
- THEN the actor profile SHALL be returned

#### Scenario: Unauthenticated request is rejected

- GIVEN no valid access cookie
- WHEN `GET /auth/me` is called
- THEN the response SHALL be `401`
