# Tasks: Base Scaffolding + Infrastructure

## Review Workload Forecast

Estimated changed lines: ~1,150–1,400 · review budget 800 · slices ≤~450.

```text
Decision needed before apply: No
Chained PRs recommended: Yes
Chain strategy: stacked-to-main
400-line budget risk: High
```

### Suggested Work Units

| Unit | Goal | PR / Base | Verify |
|------|------|-----------|--------|
| 1 | Root tooling | PR1 / `main` | `npm install` resolves both; `npm run lint` exits 0 |
| 2 | Backend runtime | PR2 / PR1 | `npm test -w delta-gim-backend`; `GET /health` 200 |
| 3 | Frontend shell | PR3 / PR2 | `npm run build -w delta-gim-front-end`; shell render |

Chain `PR1 → PR2 → PR3` (`📍` = current PR); each child branches off its parent, rebase until diffs are clean. Rollback = delete that slice's files.

> **Backend**: PR2 MUST use a dedicated skill `node-express-mongodb`, created **before** `sdd-apply`.

Pins (2026-10-15): `@mui/material` 9.x, `react-router` 8.x (not `react-router-dom`), `express` 5.x, `mongoose` 9.x, `@tanstack/react-query` 5.x, `vite` 8.x, `vitest` 5.x.

## Phase 1: Root Tooling (PR1)

- [x] 1.1 Root `package.json`: private, workspaces `[delta-gim-backend, delta-gim-front-end]`; scripts `dev/lint/test/format/build` via `npm -ws`.
- [x] 1.2 `tsconfig.base.json` (`strict`); packages extend it.
- [x] 1.3 `eslint.config.js` (flat), `.prettierrc`, `.editorconfig`.
- [x] 1.4 `.gitignore`: `node_modules/`, `dist/`, `.env`; keep `.env.example`. (Already satisfied by the pre-existing root `.gitignore`; no change required.)
- [x] 1.5 Stub `package.json`+`tsconfig.json` per package for root install.
- [x] 1.6 `openspec/config.yaml`: set `apply.test_command`/`verify.*_command`; keep `tdd: false`.

## Phase 2: Backend Runtime (PR2)

- [ ] 2.1 Deps `express@5 mongoose@9 zod cors dotenv pino`; dev `vitest@5 supertest mongodb-memory-server tsx typescript`.
- [ ] 2.2 `tsconfig.json`, `vitest.config.ts`, `.env.example` (`MONGODB_URI PORT NODE_ENV CORS_ORIGIN`).
- [ ] 2.3 `src/config/env.ts`: dotenv + zod fail-fast; exit non-zero naming the offending key.
- [ ] 2.4 `src/lib/logger.ts` (pino, redact `MONGODB_URI`/`authorization`); `src/lib/db.ts` (connect before serving, close on shutdown).
- [ ] 2.5 `src/errors/app-error.ts`: `AppError(status, code, message, details?)`.
- [ ] 2.6 `middleware/error-handler.ts` (envelope `{error:{code,message,details?}}`, opaque 500), `not-found.ts` (JSON 404), `validate.ts` (zod → 400).
- [ ] 2.7 Extension points: `request-context.ts` (`x-tenant-id` → `req.context`); `require-role.ts` (passthrough, `Role=member|reception|coach|admin`); `auth/google-token-verifier.ts` + `ActorClaims`. No enforcement.
- [ ] 2.8 `request-logger.ts`; `app.ts` factory; `server.ts` bootstrap + graceful shutdown; `modules/health/*` `GET /health`.
- [ ] 2.9 Tests: env valid/invalid, `AppError`→status, `/health` shape, 404 envelope, opaque 500, 400 invalid (Supertest + `mongodb-memory-server`).

## Phase 3: Frontend Shell (PR3)

- [ ] 3.1 Deps `react react-dom @mui/material@9 @emotion/* react-router@8 @tanstack/react-query@5`; dev `vite@8 vitest@5 jsdom @testing-library/* typescript`.
- [ ] 3.2 `vite.config.ts` (`/api` proxy + vitest), `tsconfig*.json`, `index.html` (Space Grotesk, Lexend, Material Symbols), `.env.example` (`VITE_API_URL`).
- [ ] 3.3 `theme/tokens.ts` (primary `#FF6B00`); `theme/theme.ts` (`createTheme({ cssVariables: true, colorSchemes: { dark }, typography, components })`); `styles/global.css`.
- [ ] 3.4 `lib/query-client.ts` (explicit defaults), `lib/query-keys.ts` (factory), `lib/api-client.ts` (`VITE_API_URL`, JSON, throws normalized `ApiError`).
- [ ] 3.5 `app/providers.tsx` (ThemeProvider + CssBaseline + QueryClientProvider + RouterProvider), `app/router.tsx` (`createBrowserRouter`), `app/App.tsx`, `main.tsx`.
- [ ] 3.6 `layouts/{RootLayout,PublicLayout,MemberLayout,StaffLayout}.tsx`, `components/auth/RequireRole.tsx`, `features/{health,auth}/{api,hooks,types,pages}`.
- [ ] 3.7 Tests: theme resolves `#FF6B00`/fonts, `api-client` error normalization, `RequireRole` blocks (Vitest + Testing Library, jsdom).

## Phase 4: Closeout (PR3)

- [ ] 4.1 Root `npm test`/`lint`/`build` pass; verify root install, aggregate scripts, fail-fast env, `/health`, no secret leaks.
- [ ] 4.2 Confirm `tdd: false`; tenant/RBAC/OAuth stay extension points.
