# Delta for frontend-shell

## ADDED Requirements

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

The frontend SHALL define its routing table with React Router v7 and layouts that gate routes by access level, including public and role-restricted groups.

#### Scenario: Routes render within their layout

- GIVEN the route table
- WHEN a mapped route is visited
- THEN the route SHALL render inside its assigned layout

#### Scenario: Restricted route blocks an unauthorized role

- GIVEN a route requiring a specific role
- WHEN the current role does not satisfy it
- THEN the route SHALL NOT render its protected content
- AND a fallback or redirect SHALL be shown

### Requirement: Base API Client

The frontend SHALL provide a base API client that reads its base URL from environment configuration, sends JSON requests, and normalizes non-success responses into thrown errors.

#### Scenario: Successful request returns parsed data

- GIVEN a reachable API endpoint
- WHEN a request is made through the client
- THEN the parsed JSON response SHALL be returned

#### Scenario: Non-success response becomes an error

- GIVEN an endpoint returning a non-2xx status
- WHEN a request is made through the client
- THEN the client SHALL throw a normalized error

#### Scenario: Base URL resolves from environment

- GIVEN `VITE_API_URL` is defined for production
- WHEN the client issues a request
- THEN the configured base URL SHALL be used
- AND in development a relative API path proxied to the backend SHALL be usable as fallback
