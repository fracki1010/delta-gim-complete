# Delta for deployment-packaging

## ADDED Requirements

### Requirement: Reproducible Multi-Stage Backend Image

The backend SHALL ship a multi-stage container image that compiles TypeScript in a builder stage and runs only compiled output plus production dependencies in the final stage. The image MUST target Node.js 22 or newer, MUST install dependencies deterministically from the lockfile, and the final stage MUST NOT contain source TypeScript, dev dependencies, test files, or secret material.

#### Scenario: Clean checkout builds the image

- GIVEN a clean checkout containing the lockfile
- WHEN the image is built without extra setup
- THEN the build SHALL succeed
- AND the final image SHALL contain the compiled server and production dependencies only

#### Scenario: No development artifacts in the final image

- GIVEN a completed image
- WHEN its filesystem is inspected
- THEN no TypeScript source, dev dependency, or environment file SHALL be present

### Requirement: Container Runtime Contract

The container MUST start the compiled server with `node dist/server.js`, MUST read its listening port from `$PORT`, and MUST bind `0.0.0.0` so the platform router can reach it. The process MUST run as a non-root user and MUST handle `SIGTERM` by shutting down gracefully.

#### Scenario: Server binds the injected port

- GIVEN a container started with `PORT` set to a free port
- WHEN it becomes ready
- THEN it SHALL accept connections on `0.0.0.0:$PORT`

#### Scenario: Missing port fails fast

- GIVEN a container started without `PORT`
- WHEN the process starts
- THEN it SHALL exit non-zero instead of binding a hardcoded port

#### Scenario: Liveness probe reaches the process

- GIVEN a running container
- WHEN `GET /health` is requested on `$PORT`
- THEN the response SHALL be `200`

#### Scenario: Platform stop terminates gracefully

- GIVEN a running container
- WHEN the platform sends `SIGTERM`
- THEN the process SHALL close connections and exit within the grace period

### Requirement: Build Context Exclusion

A `.dockerignore` MUST exclude at least dependency directories, build output, environment files, VCS metadata, tests, and local tooling from the build context.

#### Scenario: Local secrets never enter the build context

- GIVEN local environment files in the backend directory
- WHEN the image is built
- THEN those files SHALL NOT appear in any image layer
