# Design: Base Scaffolding + Infrastructure

## Technical Approach

Greenfield scaffold delivered as three force-chained PR slices (root tooling → backend runtime → frontend shell). Backend is a feature-module Express 5 app with zod-validated env, Mongoose lifecycle, one error middleware, and extension-point contracts for tenant/RBAC/Google OAuth (declared, not enforced). Frontend is a Vite React/TS app whose MUI theme (`createTheme` + `colorSchemes` + `cssVariables`) is the single token source, mounted with TanStack Query and React Router 8 in `app/providers.tsx`. Maps to specs `workspace-tooling`, `backend-runtime`, `frontend-shell`.

## Architecture Decisions

| Topic | Option | Tradeoff | Decision |
|-------|--------|----------|----------|
| Repo layout | npm workspaces / two folders / Turborepo | workspaces = 1 install + root scripts + future `packages/shared`; Turbo overkill at 2 apps | **npm workspaces**, keep existing dir names |
| Theme API | `palette.mode` only vs `colorSchemes` + `cssVariables` | cssVars = `theme.vars`, less flicker, SSD-safe; larger HTML | **`cssVariables: true` + `colorSchemes`** (dark default) |
| Styling layer | `sx` / `styled` / theme.components / global CSS | narrowest-first avoids scattered globals | `sx` for one-offs, `styled()` for reusable, `theme.components` for MUI defaults, `CssBaseline`/`GlobalStyles` for HTML baseline |
| Router | React Router 8 | ratified | `createBrowserRouter` from `react-router` |
| Backend flow | `routes→controller→service→model` per module | mirrors exploration; async errors free on Express 5 | feature modules + no async wrapper |
| Validation | zod at route boundary | typed, shareable later | `validate()` middleware per route |
| ODM | Mongoose vs driver | Mongoose refs/populate fit bookings | **Mongoose** |
| TDD | strict on/off | tooling ≠ mandate | **remains `false`**; tests are regression, not RED-first |

## Repository / Workspace Layout

```
delta-gim/
├── package.json            # workspaces: [backend, frontend]; dev/lint/test/format/build
├── tsconfig.base.json      # shared strict TS base
├── eslint.config.js        # ESLint 9 flat (shared)
├── .prettierrc .editorconfig .gitignore
├── delta-gim-backend/
│   ├── package.json tsconfig.json vitest.config.ts .env.example
│   └── src/
│       ├── config/env.ts           # dotenv + zod, fail-fast typed config
│       ├── lib/db.ts lib/logger.ts # mongoose lifecycle; pino w/ redaction
│       ├── errors/app-error.ts     # AppError(status, code, msg, details?)
│       ├── middleware/{error-handler,not-found,validate,request-context,require-role,request-logger}.ts
│       ├── auth/google-token-verifier.ts  # interface only
│       ├── modules/health/{health.routes,health.controller}.ts
│       └── app.ts server.ts        # factory; bootstrap + graceful shutdown
│   └── tests/{unit,integration}/
└── delta-gim-front-end/
    ├── package.json vite.config.ts vitest.config.ts tsconfig*.json index.html .env.example
    └── src/
        ├── main.tsx
        ├── app/{App.tsx,providers.tsx,router.tsx}
        ├── theme/{theme.ts,tokens.ts}
        ├── layouts/{RootLayout,PublicLayout,MemberLayout,StaffLayout}.tsx
        ├── components/{ui/,auth/RequireRole.tsx}
        ├── features/{health,auth}/  # api.ts hooks.ts types.ts pages/
        ├── lib/{api-client,query-client,query-keys}.ts
        └── styles/global.css
```

## Backend Request Lifecycle

```
request → requestLogger → cors(env.CORS_ORIGIN) → json()
        → requestContext()            # req.context = { tenantId, actorId?, role? }
        → [requireRole(roles)]  seam  # declares role; passthrough in scaffold
        → validate(schema)            # zod → 400 { error } before controller
        → controller → service → model (Mongoose)
        → response
   any throw ─────────────→ errorHandler → { error: { code, message, details? } }
```

- **Extension points (no flows):** `Role = 'member' | 'reception' | 'coach' | 'admin'`; `request-context.ts` reads `x-tenant-id` into `req.context`; `require-role.ts` exposes `requireRole(...roles)` that documents the route requirement but does not enforce; `GoogleTokenVerifier` is an interface + typed `ActorClaims`.

## Frontend Data Flow

```
main.tsx → providers.tsx (ThemeProvider + CssBaseline + QueryClientProvider + RouterProvider)
  RouterProvider → route tree
    → RootLayout → PublicLayout | MemberLayout(RequireRole member) | StaffLayout(RequireRole reception|coach|admin)
    → feature/page → hook (useQuery) → api-client.fetch(baseURL) → backend /api
                       ↑ query-keys factory           ↓ non-2xx → thrown ApiError → query error state
```

## Interfaces / Contracts

```ts
// backend response envelope (all errors)
type ApiErrorBody = { error: { code: string; message: string; details?: unknown } };
// frontend client throws this shape
class ApiError extends Error { status: number; code: string; details?: unknown }
// role contract shared shape (re-declared frontend until packages/shared lands)
type Role = 'member' | 'reception' | 'coach' | 'admin';
```

Theme: `createTheme({ cssVariables: true, colorSchemes: { dark: { palette: { primary: { main: '#FF6B00' } } } }, typography: { h1–h4: Space Grotesk, body1/body2: Lexend }, components })`. Fonts + Material Symbols via `index.html` `<link>`; `tokens.ts` holds brand constants.

## Data Model Outline (outline only)

```
Tenant 1─* User 1─* Booking ──* ScheduledSession
                1─* WaitlistEntry ──┘
                1─* Pass/Credit
Coach 1─* ScheduledSession *─1 Activity
SupportContact (static, per tenant)
```
**Every collection carries `tenantId` (indexed).** Booking unique compound `(tenantId, user, session)`. Availability = capacity − confirmed bookings (later change).

## Cross-Cutting

- **Env:** backend `.env` (gitignored) + `.env.example`; zod fail-fast on `MONGODB_URI PORT NODE_ENV CORS_ORIGIN`. Frontend `VITE_API_URL` (prod) with `/api` Vite proxy (dev).
- **CORS:** `cors({ origin: env.CORS_ORIGIN })`, credentials off until auth lands.
- **Secrets:** Mongo URI never committed/logged; pino redacts `MONGODB_URI` and `authorization`.
- **Errors:** backend envelope → `api-client` normalizes to `ApiError` → TanStack Query `error` state.

## File Changes

| Area | Action | Description |
|------|--------|-------------|
| root `package.json`, `tsconfig.base.json`, `eslint.config.js`, prettier/editorconfig | Create | Workspaces + shared tooling |
| `delta-gim-backend/**` | Create | Express/Mongoose skeleton + tests |
| `delta-gim-front-end/**` | Create | Vite/MUI shell + tests |
| `openspec/config.yaml` | Modify | `apply.test_command`, `verify.*_command`, keep `tdd: false` |

## PR Chain Map (force-chained, ~400-line budget each)

| Slice | Baseline | Contents | Start | Finish / Verification |
|-------|----------|----------|-------|-----------------------|
| **PR1 Root tooling** | feature branch | root manifest, tsconfig base, lint/format, gitignore, config.yaml | empty repo | `npm install` resolves both; `npm run lint` exits 0 |
| **PR2 Backend runtime** | PR1 | `delta-gim-backend/**` | root install works | `npm test -w delta-gim-backend`; `GET /health` 200; fail-fast env test |
| **PR3 Frontend shell** | PR2 | `delta-gim-front-end/**` | backend package exists | `npm run build -w delta-gim-front-end`; shell render test |

Each child PR targets the previous slice's branch; rebase until diffs are clean.

## Testing Strategy

| Layer | What | Approach |
|-------|------|----------|
| Unit (BE) | env validation valid/invalid, `AppError`→status, context middleware | Vitest |
| Integration (BE) | `/health` shape, 404 envelope, opaque 500, 400 on bad zod input, db-ready health | Supertest + `mongodb-memory-server` |
| Unit (FE) | theme resolves `#FF6B00`/fonts, `api-client` error normalization, `RequireRole` blocks | Vitest + Testing Library (jsdom) |
| E2E | — | out of scope at scaffold |

`tdd: false` → tests are regression/coverage, not RED-GREEN-REFACTOR.

## Migration / Rollout

No migration required (greenfield, no consumers, no production data). Rollback = delete added scaffold and restore `openspec/config.yaml`.

## Open Questions

- [x] MUI major resolved to `@mui/material` 9.x (ratified in `tasks.md`). Used APIs (`cssVariables`, `colorSchemes`, `theme.vars`) are stable v6–v9 and confirmed against v9 at apply (`theme.vars` typing requires the `CssThemeVariables` augmentation).
- [ ] `delivery_strategy`: this design assumes **auto-chain** (force-chained). Orchestrator must confirm before `sdd-tasks`.
- [x] React Router package: use unified `react-router` 8.x, not `react-router-dom`.
