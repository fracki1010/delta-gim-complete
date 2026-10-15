# Proposal: Base Scaffolding + Infrastructure

## Intent

`delta-gim` is greenfield — no code, tooling, or tests. This change establishes the monorepo, tooling, backend/frontend skeletons, and UI theme so later feature work starts from a type-safe, test-ready baseline.

## Scope

### In Scope
- npm workspaces root keeping `delta-gim-backend/` and `delta-gim-front-end/` as packages.
- TypeScript both sides; ESLint 9 + Prettier.
- Vitest, Supertest, `mongodb-memory-server`, Testing Library.
- Backend: zod-validated env (fail-fast), Mongoose connection layer, Express 5 feature-module skeleton, centralized error handling, `/health`.
- Frontend: Vite + React + MUI theme (dark surface, orange `#FF6B00`, Space Grotesk + Lexend, Material Symbols), TanStack Query provider, router skeleton, API client.
- Domain model OUTLINE only: tenants, users/roles, sessions, bookings, waitlist, passes.

### Out of Scope
- Any real feature endpoint/UI (booking, waitlist, passes, staff panel).
- Payments, notifications, deployments/CI, Google OAuth implementation.

## Capabilities

### New Capabilities
- `workspace-tooling`: monorepo layout, root scripts, TS/lint/format/test config.
- `backend-runtime`: fail-fast env, Mongo lifecycle, Express skeleton, error handling, health route.
- `frontend-shell`: MUI theme tokens, app shell, routing skeleton, query provider, API client.

### Modified Capabilities
- None — greenfield, no existing specs.

## Approach

Backend uses a feature-module layout (`routes → controller → service → model`) with `config/env.ts` (zod fail-fast) and `lib/db.ts`; Express 5 routes async errors natively into one `errorHandler` returning `{ error: { code, message } }`. Frontend uses feature modules + shared `components/ui`; MUI `createTheme` with `colorSchemes` and CSS variables maps M3-like tokens. QueryClient + React Router mount in `app/providers.tsx`. Delivered as chained PR slices (root tooling → backend → frontend).

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `package.json` (root) | New | Workspaces + root scripts |
| `delta-gim-backend/src/**` | New | Express/Mongoose skeleton |
| `delta-gim-backend/.env.example` | New | Documented env keys |
| `delta-gim-front-end/src/**` | New | Vite/MUI shell |
| `openspec/config.yaml` | Modified | test/build commands; tdd decision |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| MUI MD2 default drifts from reference | Med | Token-driven theme; visual acceptance |
| Scaffold exceeds 800-line review budget | High | Chained/stacked PR slices |
| No backend/React skill in registry | Med | Create `node-express-mongodb` skill first |
| Mongo URI leaked to log/commit | Low | `.gitignore` + logger redaction |

## Rollback Plan

No commits, consumers, or production data. Revert by deleting added scaffold files/dirs and restoring `openspec/config.yaml`; zero downstream impact.

## Dependencies

- Reachable MongoDB (Atlas or local) for connection tests.
- Confirmed versions (MUI v6/v7, Express 5, React). Express 5 + Mongoose; React Router v7; `packages/shared` deferred; strict TDD stays `false`.

## Success Criteria

- [ ] `npm install` from root installs both packages.
- [ ] Backend fails fast on missing env and serves `/health`.
- [ ] Frontend renders the shell with the dark/orange MUI theme and routes.
- [ ] `npm test`, `npm run lint`, `npm run build` pass at root.
