# Delta for workspace-tooling

## ADDED Requirements

### Requirement: Monorepo Workspace Layout

The repository SHALL define an npm workspaces root whose packages are `delta-gim-backend` and `delta-gim-front-end`. A single install from the root MUST install dependencies for both packages.

#### Scenario: Single root install resolves both packages

- GIVEN a fresh checkout with the root workspace manifest
- WHEN `npm install` runs from the repository root
- THEN dependencies for both packages SHALL be installed
- AND no separate per-package install SHALL be required

#### Scenario: Package names match the existing directories

- GIVEN the workspace manifest
- WHEN workspace globs are expanded
- THEN `delta-gim-backend` and `delta-gim-front-end` SHALL each be recognized as a workspace package

### Requirement: Root Automation Scripts

The root manifest SHALL expose `dev`, `lint`, `test`, `format`, and `build` scripts that delegate to workspace packages. A root script MUST exit non-zero when any targeted package fails.

#### Scenario: Aggregate test run

- GIVEN both packages define a test script
- WHEN `npm test` runs from the root
- THEN tests SHALL run across the workspace packages
- AND the exit code SHALL be non-zero if any package test fails

#### Scenario: Aggregate lint run

- GIVEN a file violating lint rules
- WHEN `npm run lint` runs from the root
- THEN lint SHALL report the violation
- AND the command SHALL exit non-zero

### Requirement: Shared TypeScript Configuration

Both packages SHALL use TypeScript with a shared base configuration and strict type checking enabled.

#### Scenario: Strict typing enforced

- GIVEN the shared base tsconfig
- WHEN a package compiles with a type error
- THEN the compile command SHALL fail
- AND the error SHALL identify the offending location

#### Scenario: Build type-checks before emitting

- GIVEN a package build script
- WHEN `npm run build` runs
- THEN type checking SHALL run before output is emitted

### Requirement: Lint and Format Convention

The repository SHALL provide an ESLint flat configuration and Prettier configuration shared across workspaces.

#### Scenario: Format check detects drift

- GIVEN a file not matching Prettier rules
- WHEN the format check runs
- THEN it SHALL report the file as unformatted
- AND SHALL exit non-zero

### Requirement: Test Tooling Availability

The scaffold SHALL install Vitest, Supertest, `mongodb-memory-server`, and Testing Library and make them runnable. Strict TDD SHALL remain disabled for this change.

#### Scenario: Test runner executes

- GIVEN the scaffolded test tooling
- WHEN `npm test` runs
- THEN the configured runner SHALL execute the existing suites
- AND SHALL report a pass/fail summary

#### Scenario: Isolated in-memory database for integration tests

- GIVEN a backend integration test needing MongoDB
- WHEN the test starts
- THEN `mongodb-memory-server` SHALL provision an ephemeral instance
- AND the instance SHALL be torn down after the test

#### Scenario: Strict TDD stays off

- GIVEN the tooling is installed
- WHEN the change is complete
- THEN strict TDD SHALL remain `false`
- AND RED-GREEN-REFACTOR SHALL NOT be required

### Requirement: Version-Control Hygiene

The repository SHALL ignore dependency and build output directories and local environment files, while keeping a committed environment example. Secrets MUST NOT be committed.

#### Scenario: Environment files

- GIVEN a local `.env` file with real values
- WHEN the repository status is evaluated
- THEN `.env` SHALL be ignored
- AND a `.env.example` SHALL remain tracked

#### Scenario: No build or dependency output tracked

- GIVEN generated output directories
- WHEN the repository status is evaluated
- THEN `node_modules/` and build output directories SHALL be ignored
