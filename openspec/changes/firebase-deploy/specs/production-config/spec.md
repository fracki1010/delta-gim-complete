# Delta for production-config

## ADDED Requirements

### Requirement: Runtime Secret Injection

Production secrets MUST be supplied at runtime from the platform secret store and MUST NOT be present in the repository, the image, or build output. The backend secret contract MUST cover `MONGODB_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CSRF_SECRET`, `GOOGLE_CLIENT_ID`, `CORS_ORIGIN`, and `COOKIE_SECURE`.

#### Scenario: Secrets arrive from the environment

- GIVEN a deployed instance
- WHEN it boots
- THEN every secret SHALL be read from injected runtime configuration
- AND none SHALL be readable from the container image

#### Scenario: Repository holds placeholders only

- GIVEN the repository contents
- WHEN they are scanned
- THEN only placeholder examples SHALL be present
- AND no real credential SHALL be found

### Requirement: Production Configuration Strictness

Boot validation MUST reject production configurations that are well-typed but insecure. When `NODE_ENV` is `production`, `COOKIE_SECURE` MUST be `true` and `CORS_ORIGIN` MUST be the concrete Hosting origin, never a wildcard. The same origin MUST accept first-party cookies without cross-site relaxation.

#### Scenario: Insecure cookie flag rejected

- GIVEN `NODE_ENV=production` and `COOKIE_SECURE=false`
- WHEN the process boots
- THEN it SHALL exit non-zero and name the offending key

#### Scenario: Wildcard origin rejected

- GIVEN `NODE_ENV=production` and a wildcard `CORS_ORIGIN`
- WHEN the process boots
- THEN it SHALL exit non-zero

#### Scenario: Same-origin configuration boots

- GIVEN a production origin matching the Hosting site
- WHEN the process boots
- THEN configuration validation SHALL succeed

### Requirement: Frontend Build Configuration

The frontend SHALL receive only public, `VITE_`-prefixed values at build time, and `VITE_GOOGLE_CLIENT_ID` MUST be supplied for a production build. No server secret MAY be exposed to the frontend bundle.

#### Scenario: Client ID available at build time

- GIVEN `VITE_GOOGLE_CLIENT_ID` injected for the build
- WHEN the production bundle is generated
- THEN the Google login entry SHALL have a usable client ID

#### Scenario: Missing client ID surfaces a configuration error

- GIVEN a production build without `VITE_GOOGLE_CLIENT_ID`
- WHEN the login page loads
- THEN the failure SHALL be reported instead of rendering a silent, non-functional button

### Requirement: Environment File Hygiene

`.env` files MUST be git-ignored. Only an example file with placeholder values MAY be committed, and it MUST document every required key.

#### Scenario: Local environment files are ignored

- GIVEN a developer creates a local `.env`
- WHEN changes are staged
- THEN the file SHALL NOT be tracked by version control

#### Scenario: Example file documents the contract

- GIVEN the committed example file
- WHEN an operator prepares a new environment
- THEN it SHALL list every required key with placeholder values only
