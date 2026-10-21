# frontend-shell Specification

## Requirements

### Requirement: Vite React TypeScript Shell

The frontend SHALL be a Vite application using React and TypeScript that mounts an application shell and produces a production build.

#### Scenario: Application shell renders

- GIVEN the frontend dependencies are installed
- WHEN the app is served in development
- THEN the application shell SHALL render

#### Scenario: Production build emits assets

- GIVEN the frontend source
- WHEN `npm run build` runs
- THEN static production assets SHALL be emitted
- AND type checking SHALL pass

### Requirement: Material UI Theme Tokens

The frontend SHALL build its theme with Material UI `createTheme` using `colorSchemes` and CSS variables, defaulting to a dark surface. The primary accent MUST be `#FF6B00`; typography MUST use Space Grotesk and Lexend; Material Symbols MUST be available for iconography.

#### Scenario: Dark color scheme with orange accent

- GIVEN the generated theme
- WHEN the dark color scheme is applied
- THEN the surface SHALL be dark
- AND the primary accent SHALL resolve to `#FF6B00`

#### Scenario: Typography tokens resolve to the required fonts

- GIVEN the theme typography configuration
- WHEN a heading and body element render
- THEN the fonts SHALL resolve to Space Grotesk and Lexend

#### Scenario: Material Symbols available

- GIVEN the global styles are loaded
- WHEN an icon element using Material Symbols renders
- THEN the icon font SHALL be available

### Requirement: TanStack Query Provider

The frontend SHALL configure a TanStack Query client with explicit defaults and provide it at the application root.

#### Scenario: Queries use configured defaults

- GIVEN a component using a TanStack Query hook
- WHEN the component mounts within the provider
- THEN the query SHALL use the configured client defaults

### Requirement: Query-Key Factory

The frontend SHALL centralize query keys in a single factory rather than inline literals.

#### Scenario: Feature keys come from the factory

- GIVEN a feature query
- WHEN its key is defined
- THEN the key SHALL originate from the centralized factory

### Requirement: Role-Gated Routing Skeleton

The frontend SHALL define its routing table with React Router 8 and layouts gating routes by access level: public, guest-only, and role-restricted. Guards MUST distinguish loading, authenticated, and unauthenticated states so bootstrap never causes a flash redirect, and authenticated users MUST be redirected away from the login page.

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

The frontend SHALL provide a base API client reading its base URL from environment configuration, sending JSON and cookies (`credentials: 'include'`), normalizing non-success responses into thrown errors, attaching the CSRF header on mutations, and retrying once after a successful refresh on `401`. In a production build the base URL MUST resolve to the same-origin `/api` path so requests travel through the Hosting rewrite as first-party traffic and existing `SameSite=Lax` cookies stay valid. No absolute cross-origin API origin MAY be required for a production build.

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
