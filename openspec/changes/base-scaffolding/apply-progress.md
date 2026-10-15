# Apply Progress: Base Scaffolding + Infrastructure

## Slice / Delivery

- **Change**: `base-scaffolding`
- **Slice**: PR1 — Root Workspace Tooling (Phase 1 only)
- **Branch**: `feat/scaffold-root-tooling` (branched from `main`)
- **Chain strategy**: `stacked-to-main` — PR1 targets `main`; PR2 will branch from this slice; PR3 from PR2.
- **Remote**: **NONE configured.** The repository has no git remote, so this slice is **committed locally only**. No push and no PR were created.
- **Mode**: Standard (Strict TDD is `false` in `openspec/config.yaml`; no RED-GREEN-REFACTOR gating).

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

## Remaining (later slices)

- **PR2 — Backend runtime** (Phase 2, tasks 2.1–2.9), branches from this branch.
- **PR3 — Frontend shell** (Phase 3 + closeout, tasks 3.1–3.7, 4.1–4.2), branches from PR2.
- Optional: codify shared `packages/shared` later; not in scope of this change.

## Deviations / Notes

- None from the root-tooling design. Package stubs are intentionally minimal (name/type/lint script only); runtime deps and scripts land in PR2/PR3.
- Package `lint` scripts use `--no-error-on-unmatched-pattern` so an empty package (no `src/` yet) lints cleanly instead of erroring; harmless once source exists.

## Risks

- **Linter major lag**: `eslint@9` is now in maintenance (latest is 10.x). Design mandates ESLint 9, so it is pinned at `^9.39.5`. Revisit in a later change.
- **TypeScript pinned to 5.9.x**: `typescript-eslint@8.71.2` supports `typescript <6.1.0`, while latest TS is 7.x. TypeScript is pinned at `^5.9.3` to keep lint/type-check compatible. Revisit when typescript-eslint supports TS 7.
- **Lockfile review noise**: committed generated lockfile inflates raw diff size beyond the 400-line budget.
