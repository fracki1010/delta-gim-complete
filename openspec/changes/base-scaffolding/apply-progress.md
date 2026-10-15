# Apply Progress: Base Scaffolding + Infrastructure

> Cumulative record for change `base-scaffolding`. PR1 is preserved below; PR2 is appended after it.

## Delivery Summary

- **Change**: `base-scaffolding`
- **Chain strategy**: `stacked-to-main` (`force-chained`) — PR1 (root tooling) → PR2 (backend runtime) → PR3 (frontend shell); each child branches from its parent, rebase until diffs are clean.
- **Remote**: **NONE configured.** The repository has no git remote, so every slice is **committed locally only** — no push and no PR were created.
- **Mode**: Standard (Strict TDD is `false` in `openspec/config.yaml`; tests are additive regression, not RED-GREEN-REFACTOR gating).

## PR1 — Root Workspace Tooling (Phase 1)

- **Slice**: PR1 — Root Workspace Tooling (Phase 1 only)
- **Branch**: `feat/scaffold-root-tooling` (branched from `main`)
- **Chain position**: base slice; PR2 branches from it.

## Commits (conventional, no AI/Co-Authored-By attribution)

| Commit | Message | Work unit |
|--------|---------|-----------|
| `a45261b` | `chore(workspace): set up npm workspaces root with backend and frontend stubs` | Root manifest + package stubs + lockfile |
| `f5674d8` | `chore(typescript): add shared strict base config and package tsconfigs` | Shared TS base + package tsconfigs |
| `7aeeeb4` | `chore(lint): add flat ESLint config, Prettier, and EditorConfig` | Lint/format convention |
| `1b7feb3` | `chore(openspec): wire apply and verify commands for the scaffold` | SDD config wiring |

Baseline (pre-existing, on `main`): `1191f27 chore: bootstrap openspec planning context and root gitignore`.

## Completed Tasks (Phase 1)

- [x] 1.1 Root `package.json`: private, workspaces `[delta-gim-backend, delta-gim-front-end]`; scripts `dev/lint/test/format/build` delegate via `npm -ws`.
- [x] 1.2 `tsconfig.base.json` with `strict` and shared strict flags; both packages extend it.
- [x] 1.3 `eslint.config.js` (ESLint 9 flat), `.prettierrc`, `.prettierignore`, `.editorconfig`.
- [x] 1.4 `.gitignore`: `node_modules/`, `dist/`, `.env` — already satisfied by the pre-existing root `.gitignore`; left untouched.
- [x] 1.5 Stub `package.json` + `tsconfig.json` per package for a single root install.
- [x] 1.6 `openspec/config.yaml`: `apply.test_command = "npm test"`, `verify.test_command = "npm test"`, `verify.build_command = "npm run build"`; `tdd` kept `false`.

## Files Changed

| File | Action | What Was Done |
|------|--------|---------------|
| `package.json` | Created | Workspaces root, engine floor, aggregate scripts, shared tooling devDeps |
| `package-lock.json` | Created | Generated lockfile (see Workload note) |
| `tsconfig.base.json` | Created | Shared strict TypeScript base |
| `eslint.config.js` | Created | ESLint 9 flat config (js + typescript-eslint + prettier + scoped globals) |
| `.prettierrc` / `.prettierignore` | Created | Prettier convention; ignores generated and SDD paths |
| `.editorconfig` | Created | Editor baseline |
| `delta-gim-backend/package.json` + `tsconfig.json` | Created | Package stub (lint script; TS extends base) |
| `delta-gim-front-end/package.json` + `tsconfig.json` | Created | Package stub (lint script; TS extends base with DOM + jsx) |
| `openspec/config.yaml` | Modified | apply/verify commands |

## Verification (PR1 acceptance)

| Check | Command | Result |
|-------|---------|--------|
| Single root install resolves both packages | `npm install` | exit 0; `npm query ".workspace"` lists `delta-gim-backend` + `delta-gim-front-end` |
| Aggregate lint exits 0 | `npm run lint` | exit 0 across both workspaces |
| Aggregate lint fails on violation | injected `any` violation → `npm run lint` | exit 1 (non-zero propagates) |
| Prettier convention consistent | `npm run format:check` | exit 0 — all files match |
| Flat config valid | `npx eslint eslint.config.js` | exit 0 |

## Workload / PR Boundary

- **Changed lines (human-reviewable, excluding generated lockfile)**: ~150 additions + 3 deletions.
- **Changed lines (total incl. generated lockfile)**: ~1,720.
- `package-lock.json` is **machine-generated** (1,570 lines) and recommended to be excluded from reviewer line-count accounting; it is committed because reproducible installs require a root lockfile and this is the slice that owns root tooling.
- **Boundary**: starts from `main` (empty repo + planning artifacts) and ends with a workspace that installs and lints as one unit. Rollback = delete the slice's files and restore `openspec/config.yaml`.

## PR2 — Backend Runtime (Phase 2)

- **Slice**: PR2 — Backend runtime (`delta-gim-backend/**` only)
- **Branch**: `feat/scaffold-backend-runtime` (branched from `feat/scaffold-root-tooling`)
- **Chain position**: child of PR1; PR3 branches from it.

### Commits (conventional, no AI/Co-Authored-By attribution)

| Commit | Message | Work unit |
|--------|---------|-----------|
| `9e8b698` | `feat(backend): add fail-fast env config, logger, and Mongoose lifecycle` | Runtime foundation: deps, tsconfig/vitest, `.env.example`, `config/env.ts`, `lib/logger.ts`, `lib/db.ts`, env unit tests |
| `69f291b` | `feat(backend): add Express 5 app factory, error handling, and health route` | HTTP runtime: `AppError`, middleware, auth seam, health module, `app.ts`, `server.ts`, integration tests |

### Completed Tasks (Phase 2)

- [x] 2.1 Pinned deps: `express@5.3.0 mongoose@9.11.2 zod@4.6.7 cors@2.8.6 dotenv@18.0.8 pino@10.4.0`; dev `vitest@5.0.5 supertest@7.3.1 mongodb-memory-server@11.3.0 tsx@4.23.15 typescript@5.9.3`.
- [x] 2.2 `tsconfig.json` (+ `tsconfig.build.json`), `vitest.config.ts`, `.env.example` (`MONGODB_URI PORT NODE_ENV CORS_ORIGIN`).
- [x] 2.3 `src/config/env.ts`: dotenv + zod fail-fast; `loadEnv` logs offending keys and `process.exit(1)`; `parseEnv` is pure/testable.
- [x] 2.4 `src/lib/logger.ts` (pino, redacts `MONGODB_URI` + `authorization`); `src/lib/db.ts` (connect before serving, close on shutdown, never logs URI).
- [x] 2.5 `src/errors/app-error.ts`: `AppError(status, code, message, details?)`.
- [x] 2.6 `middleware/error-handler.ts` (envelope `{error:{code,message,details?}}`, opaque 500, delegates when headers sent), `not-found.ts` (JSON 404), `validate.ts` (zod → 400 `VALIDATION_ERROR`).
- [x] 2.7 Extension points (no enforcement): `request-context.ts` (`x-tenant-id` → `req.context`), `require-role.ts` (`Role=member|reception|coach|admin`, passthrough), `auth/google-token-verifier.ts` + `ActorClaims`.
- [x] 2.8 `request-logger.ts`, `app.ts` factory (testable), `server.ts` bootstrap + graceful shutdown (SIGINT/SIGTERM), `modules/health/*` `GET /health`.
- [x] 2.9 Tests: env valid/invalid (unit), `AppError`→status, `/health` shape, 404 envelope, opaque 500, 400 invalid, native async rejection (Supertest + `mongodb-memory-server`).

### Files Changed

| File | Action | What Was Done |
|------|--------|---------------|
| `delta-gim-backend/package.json` | Modified | Runtime + dev deps, `dev/build/start/test/typecheck/lint` scripts |
| `delta-gim-backend/tsconfig.json` | Modified | NodeNext module resolution, node types, includes src + tests |
| `delta-gim-backend/tsconfig.build.json` | Created | Build-only emit from `src/` to `dist/` |
| `delta-gim-backend/vitest.config.ts` | Created | Node env, `tests/**/*.test.ts`, setup file |
| `delta-gim-backend/.env.example` | Created | Documented keys, placeholder values only |
| `delta-gim-backend/src/config/env.ts` | Created | zod fail-fast typed config (`parseEnv` / `loadEnv`) |
| `delta-gim-backend/src/lib/logger.ts` | Created | pino with secret redaction |
| `delta-gim-backend/src/lib/db.ts` | Created | Mongoose connect/disconnect/readyState |
| `delta-gim-backend/src/errors/app-error.ts` | Created | `AppError(status, code, message, details?)` |
| `delta-gim-backend/src/middleware/*.ts` | Created | error-handler, not-found, validate, request-context, require-role, request-logger |
| `delta-gim-backend/src/auth/google-token-verifier.ts` | Created | `GoogleTokenVerifier` interface + `ActorClaims` (interface only) |
| `delta-gim-backend/src/modules/health/*` | Created | `GET /health` route + controller |
| `delta-gim-backend/src/app.ts` | Created | Express 5 app factory (side-effect free) |
| `delta-gim-backend/src/server.ts` | Created | Bootstrap + graceful shutdown |
| `delta-gim-backend/tests/**` | Created | Setup + unit/integration suites |
| `package-lock.json` | Modified | Generated lockfile for new backend deps |

### Verification (PR2 acceptance)

| Check | Command | Result |
|-------|---------|--------|
| Typecheck | `npm run typecheck -w delta-gim-backend` | exit 0 |
| Lint (workspace) | `npm run lint` | exit 0 |
| Tests | `npm test -w delta-gim-backend` | 3 files, **12/12 pass** (11.05s) |
| Build | `npm run build` | exit 0; emits `delta-gim-backend/dist` |
| Built ESM loads under Node | `node -e "import('./dist/app.js')..."` | `buildApp OK: true` |
| `/health` shape | Supertest + `mongodb-memory-server` | `200 { status:'ok', database:'connected', uptime, timestamp }` |
| `.env` ignored / `.env.example` tracked | `git check-ignore delta-gim-backend/.env` | ignored via `.gitignore:13`; example tracked |

### Workload / PR Boundary (PR2)

- **Changed lines (human-reviewable, excluding generated lockfile)**: ~715 additions+deletions across source, config, and tests.
- **Changed lines (total incl. generated lockfile)**: ~4,550.
- **Boundary**: starts from PR1's branch (root install works) and ends with a backend package that typechecks, lints, tests green, and builds. Rollback = delete `delta-gim-backend/src`, `tests`, config files, and revert `package.json`/lockfile.
- **Budget note**: the human-authored slice exceeds the ~450-line target. Scope was the orchestrator-assigned PR2 work unit (backend runtime incl. required tests 2.9); the generated lockfile dominates raw diff size.

### Deviations / Notes (PR2)

- `AppError`/`middleware` live under `src/errors/` + `src/middleware/` following `design.md` (the skill example uses `shared/` + `middlewares/`); design is authoritative here.
- `validate` stores parsed input in `req.validated` and also replaces `req.body` on success. It does not assign `req.query`/`req.params` (Express 5 treats `req.query` as a getter), so validated query/params are read from `req.validated`.
- `tsconfig` sets `module`/`moduleResolution` to `NodeNext` (backend-only override of the shared `bundler` base) so the compiled `dist/` runs as native Node ESM with `.js` import specifiers.
- Backend `typescript` pinned to `^5.9.3` (matches PR1's pin for typescript-eslint compatibility), not the newer 7.x.
- `GET /health` always returns `200`; readiness is expressed via `status: ok|degraded` and `database`.

### Risks (PR2)

- `mongodb-memory-server` downloads a MongoDB binary on first run (network dependency for cold CI). Mitigate with a cache/prebuilt binary in CI.
- Two open `.gitignore`/`.atl` working-tree changes from `sdd-init` remain uncommitted and are **not** part of PR2; PR2 neither touched nor overwrote the root `.gitignore`.

## Remaining (later slices)

- **PR3 — Frontend shell** (Phase 3 + closeout, tasks 3.1–3.7, 4.1–4.2), branches from `feat/scaffold-backend-runtime`.
- Optional: codify shared `packages/shared` later; not in scope of this change.

## Deviations / Notes

- None from the root-tooling design. Package stubs are intentionally minimal (name/type/lint script only); runtime deps and scripts land in PR2/PR3.
- Package `lint` scripts use `--no-error-on-unmatched-pattern` so an empty package (no `src/` yet) lints cleanly instead of erroring; harmless once source exists.

## Risks

- **Linter major lag**: `eslint@9` is now in maintenance (latest is 10.x). Design mandates ESLint 9, so it is pinned at `^9.39.5`. Revisit in a later change.
- **TypeScript pinned to 5.9.x**: `typescript-eslint@8.71.2` supports `typescript <6.1.0`, while latest TS is 7.x. TypeScript is pinned at `^5.9.3` to keep lint/type-check compatible. Revisit when typescript-eslint supports TS 7.
- **Lockfile review noise**: committed generated lockfile inflates raw diff size beyond the 400-line budget.
