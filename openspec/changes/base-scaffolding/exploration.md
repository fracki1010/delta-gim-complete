# Exploration: Base Scaffolding + Infrastructure

Change: `base-scaffolding`
Artifact store: `openspec`
Domain coverage: monorepo layout, tooling, backend/frontend architecture, env/config, UI system, domain-model outline, skill gap

## Current State

`delta-gim` is greenfield. There is **no application code, no `package.json`, no tooling, and no tests**.

Verified state (read in this session):

- Repo root: `/mnt/A20073E00073B9BD/react-apps/delta-gim` — git initialized on `main`, no commits, minimal `.gitignore` (covers `node_modules/`, `dist/`, `.env`, `!.env.example`).
- `delta-gim-backend/` and `delta-gim-front-end/` exist but are **empty directories**.
- `openspec/` is bootstrapped: `openspec/config.yaml` (`apply.tdd: false`), `openspec/specs/.gitkeep`, `openspec/changes/archive/.gitkeep`.
- `.atl/skill-registry.md` exists (generated 2026-10-15).

Decided stack (user):

- Backend: Node.js + Express + MongoDB.
- Frontend: React + Vite + TanStack Query + Material 3.
- User wants **feature modules** in the frontend and an **organized backend structure**.

Product reference (target app, context only): "KEOPS GYM" — mobile-first, dark theme, orange accent `#FF6B00`, fonts Space Grotesk + Lexend, Material Symbols; day carousel, activity filters, class cards with availability badges, 1-tap booking, waitlist notify, WhatsApp banner, bottom nav.

## Affected Areas

All paths are **to be created** by this change (nothing exists yet). No existing file is modified except `openspec/config.yaml` (test command / tdd fields).

- `package.json` (root) — workspace manifest + root scripts (if workspaces chosen).
- `delta-gim-backend/` — Express API scaffold.
- `delta-gim-front-end/` — React/Vite scaffold.
- `openspec/config.yaml` — update `apply.test_command`, `verify.test_command`, `verify.build_command`; revisit `apply.tdd`.
- `.gitignore` — already sufficient; may add `.env.local`, `*.env` variants if used.
- `.atl/skill-registry.md` — regenerate after new backend/frontend skills are created.

## Investigation & Approaches

### 1. Repo layout

| Approach | Pros | Cons | Complexity |
|----------|------|------|------------|
| (a) Two sibling folders as-is | Zero tooling overhead; matches current dirs | Duplicated tooling config; two installs; no root scripts; no shared types | Low |
| (b) npm/pnpm workspaces | Single install; hoisted dev deps; root `dev`/`lint`/`test` scripts; ready for a future `packages/shared` (DTOs, query keys, zod schemas) | Some hoisting nuances; workspace config to maintain | Low–Med |
| (c) Turborepo | Task graph + remote/local caching; scales to many packages | Overkill for 2 apps; extra abstraction/learning curve; little cache value at this size | Med–High |

**Recommendation: (b) npm workspaces.** Keep the two existing folder names as workspace packages and add a root `package.json` with `"workspaces": ["delta-gim-backend", "delta-gim-front-end"]`. This is the smallest step that gives unified install/scripts and leaves the door open for `packages/shared` (shared TypeScript DTOs and query keys) without adopting Turborepo's complexity. Migrate to Turborepo later only if build caching becomes a real pain (low migration cost).

### 2. Language: JavaScript vs TypeScript

| Approach | Pros | Cons | Complexity |
|----------|------|------|------------|
| JS both sides | Fastest start; no build step | No type safety on domain model; risky refactors; TanStack Query generics lost; DTO drift backend↔frontend | Low |
| TS both sides | Typed domain models/DTOs; safer refactors; TanStack Query generics; enables `packages/shared` | Build/transpile step; tsconfig maintenance | Med |

**Recommendation: TypeScript on both sides.** The domain (bookings, waitlist, passes, availability) is payload-heavy; backend↔frontend shape drift causes real bugs, and TS lets both sides share DTO types. Frontend uses Vite's native TS. Backend runs with `tsx` in dev and compiles with `tsc` for build (avoid relying on experimental Node type-stripping).

### 3. UI system for Material 3 on WEB — **primary fork**

Reference design facts: bespoke dark theme, orange `#FF6B00` accent, custom fonts (Space Grotesk + Lexend), Material Symbols icons, custom cards/badges, day carousel, bottom nav — i.e., a **design-heavy bespoke mobile-first UI**, and the reference itself is built with Tailwind-style utility CSS.

| Approach | Pros | Cons | Complexity |
|----------|------|------|------------|
| (a) MUI (`@mui/material`) | Mature; 100+ components; strong a11y; TS-first; `createTheme` + `cssVariables` + `colorSchemes` theming | MUI's default look is **MD2-flavored, not pure M3**; M3 tonal surfaces/shapes/state layers need heavy overriding; Emotion runtime; pixel fidelity to the reference requires fighting the theme | Med |
| (b) `@material/web` | **Real M3 tokens** (`--md-sys-color-*`, typescale, shape); spec-accurate | [**Maintenance mode**; M3 Expressive NOT implemented on Web]; no official React wrapper (custom-element interop quirks); SSR-unfriendly; **many needed components missing** (card, carousel, badges, most app bars, bottom-nav variants — see component table); risk of stalling on the day carousel + custom badges | Med–High |
| (c) Tailwind CSS v4 + hand-rolled M3 tokens | **Closest to the reference**; full pixel control; Tailwind v4 `@theme` maps cleanly to M3 token roles; mobile-first breakpoints built in; tiny runtime; no framework opinion to fight | You build components yourself; must enforce a11y (focus, ARIA, keyboard) manually; consistency depends on token discipline | Med |

**Recommendation: (c) Tailwind CSS v4 + hand-rolled M3 design tokens**, optionally paired with a **headless a11y primitive library** (Radix UI or React Aria) for interactive components (dialog, menu, tabs, bottom sheet) so accessibility is not hand-rolled. Rationale: the target UI is bespoke and mobile-first, it does **not** match MUI's default appearance, and several needed pieces are not implemented in `@material/web`. Naming tokens after `md.sys` roles (`--md-sys-color-*`, typescale, shape) preserves Material 3 as the design system while Tailwind provides the implementation. 

- **Fallback if the team prioritizes build speed over pixel fidelity:** MUI with a custom theme (accept an MD2-ish baseline).
- **`@material/web` is not recommended** for this React greenfield at this scope (maintenance mode + React interop + missing components).

> This is the highest-impact decision in the change and MUST be ratified by the user in the proposal phase.

### 4. Backend architecture

**Recommendation: feature-module (vertical slice) layout**, with a layered flow inside each module (`routes → controller → service → model`).

```
delta-gim-backend/
  src/
    config/env.ts            # dotenv + zod validation, fail-fast typed config
    lib/db.ts                # mongoose connection lifecycle
    lib/logger.ts            # pino logger
    middleware/
      error-handler.ts       # centralized error middleware
      not-found.ts
      request-logger.ts
      async-handler.ts       # wrap async route handlers (if needed)
      validate.ts            # zod body/params/query validation middleware
    modules/
      health/                # health.routes.ts + controller
      classes/               # (later)
      bookings/              # (later)
    app.ts                   # express app: middleware + route mounting + error handler
    server.ts                # bootstrap: connect db, listen, graceful shutdown
  tests/{unit,integration}/
  .env.example
  tsconfig.json
```

- **Validation:** `zod` schemas at the route boundary via a `validate` middleware (typed, reusable, shareable with the frontend later).
- **Error handling:** one `errorHandler`; a custom `AppError` class with HTTP status; consistent JSON error shape `{ error: { code, message, details? } }`.
- **Express version:** **Express 5** — async errors propagate to the error middleware natively, removing wrapper boilerplate.
- **ODM:** **Mongoose** (schemas, refs, population, indexes) — richer fit for bookings/waitlist/passes than the raw driver; note the tradeoff if the team prefers the official driver.
- **Config:** a single `config/env.ts` that loads and validates required env vars (fails fast at boot).

### 5. Frontend architecture

**Recommendation: feature modules + a shared design-system layer.**

```
delta-gim-front-end/
  src/
    app/
      router.tsx             # route table
      providers.tsx          # QueryClientProvider + theme
      App.tsx
    features/
      booking/               # components/ hooks/ api.ts types.ts
      my-classes/
      coach/
      help/
    components/ui/           # shared primitives (Button, Card, Badge, BottomNav...)
    lib/
      api-client.ts          # fetch wrapper: baseURL, JSON, error normalization
      query-client.ts        # QueryClient config (staleTime, retry)
      query-keys.ts          # centralized query key factory
    styles/
      tokens.css             # Tailwind v4 @theme → M3 tokens (color/typescale/shape/spacing)
      global.css             # fonts, Material Symbols, resets
    main.tsx
```

- **Routing:** **React Router v7** (mature, data APIs) as default; **TanStack Router** is the coherent alternative given existing TanStack usage (type-safe routes) but newer — call it out as an option.
- **TanStack Query:** `QueryClientProvider` in `providers.tsx`; a single `query-keys.ts` factory (e.g. `['classes', { day, activity }]`, `['bookings', userId]`); per-feature `api.ts` + `queryOptions` helpers; devtools in dev only.
- **API client:** thin `fetch` wrapper reading `VITE_API_URL` (falls back to relative `/api` in dev via proxy); normalizes non-2xx into thrown errors consumed by Query.
- **Design tokens/theme:** `styles/tokens.css` with Tailwind v4 `@theme` mapping M3 roles; Space Grotesk + Lexend and Material Symbols loaded here.

### 6. Env / config / secrets

- **Backend:** `.env` (gitignored) + committed `.env.example`; loaded by `dotenv`, validated by zod at boot. Keys: `MONGODB_URI`, `PORT`, `NODE_ENV`, `CORS_ORIGIN`. Fail fast on missing/invalid.
- **MongoDB URI:** never committed; user supplies the connection string. Local `.env` for dev; host env vars in prod. Handle Atlas `mongodb+srv://` connection; **never log the URI** (redact credentials in the logger).
- **CORS:** `cors` middleware allowlisting `CORS_ORIGIN`; keep credentials off until auth lands.
- **Vite dev proxy:** `server.proxy` in `vite.config.ts` maps `/api` → `http://localhost:<PORT>`, so the frontend calls relative `/api` in dev (no CORS) and uses `VITE_API_URL` in prod.
- `.gitignore` already ignores `.env` and keeps `!.env.example`; no change strictly required.

### 7. Tooling

- **Lint/format:** ESLint 9 flat config + `typescript-eslint` + `eslint-plugin-react-hooks` + `eslint-plugin-react-refresh` (frontend); Prettier + `eslint-config-prettier`. Config at root, extended per workspace.
- **Tests:** **Vitest** for both apps. Backend integration via **Supertest** (+ `mongodb-memory-server` for isolated DB tests); frontend component tests via `@testing-library/react` (jsdom). Coverage via Vitest v8 provider.
- **Git hooks (optional):** `lint-staged` + a lightweight hook runner (`simple-git-hooks`) to lint/format staged files. Recommend deferring unless the user wants commit-time enforcement; cheap to add later.
- **Test-runner dependency for `strict_tdd`:** `strict_tdd` is currently `false` **only because no runner exists**. This change installs Vitest + Supertest, which is the prerequisite. **Installing a runner does not automatically flip `tdd: true`** — enabling strict TDD is a separate decision to record in the proposal/design and then reflect in `openspec/config.yaml`.

### 8. High-level domain model outline (later changes — outline only)

MongoDB collections, high level:

- **User** (member / coach / admin): identity, `role`, contact, auth provider, timestamps.
- **Coach** profile (or `role: coach` on User): bio, specialties, photo.
- **Activity** (type): Cross Training, Indoor Cycle — name, color/icon token, description.
- **ScheduledSession**: activity ref, coach ref, start/end, capacity, location, recurrence; availability derived from bookings.
- **Booking**: user ref, session ref, status (`confirmed|cancelled|attended|no_show`), unique index `(user, session)`.
- **WaitlistEntry**: user ref, session ref, position, status (`waiting|notified|converted|expired`).
- **Pass / Credit** (membership): user ref, type (pack/plan), remaining credits or validity window, status.
- **SupportContact** (static config): WhatsApp number.

Relationships: User 1..* Booking; Session 1..* Booking; Session 1..* WaitlistEntry; User 1..* Pass. Availability = capacity − confirmed bookings; waitlist promotion on cancellation. **Out of scope for this change.**

### 9. Backend skill gap (RISK)

Verified against `.atl/skill-registry.md` (and the Engram-cached registry #963): the registry contains **NO Node/Express/MongoDB/backend skill**. It has `material-3`, `material-ui-theming`, `material-ui-styling`, `tailwindcss`, `heroui-react`, `accessibility`, `performance`, `pwa-development`, and SDD/process skills — but **nothing for Node, Express, MongoDB, or API design**. There is also **no generic React/Vite/TanStack Query skill**.

**Impact:** backend implementation would run with zero project skill guidance → high risk of inconsistent patterns (error handling, validation, module layout) across modules and sessions.

**Recommendation:** before backend feature implementation, create a **`node-express-mongodb`** skill via `skill-creator` codifying module layout, zod validation, centralized error handling, env config, Mongoose patterns, and Vitest+Supertest testing. Optionally create a **`react-vite-tanstack-query`** skill for the frontend conventions established here. Then regenerate the skill registry (`skill-registry refresh`).

## Recommendation

Adopt the following as the scaffolding baseline for the `base-scaffolding` change:

1. **npm workspaces** at root, keeping the two existing folders as packages.
2. **TypeScript** on both backend and frontend.
3. **Tailwind CSS v4 + hand-rolled M3 tokens** (+ Radix/React Aria for interactive a11y primitives). *Ratify this fork with the user; MUI is the speed-first fallback.*
4. Backend: **feature-module Express 5 + Mongoose**, zod validation, centralized error handling, validated env config.
5. Frontend: **feature modules**, React Router v7, TanStack Query with a centralized query-key factory, thin API client, tokens in `styles/tokens.css`.
6. Env: `.env` + `.env.example`, zod-validated; Vite dev proxy for `/api`; CORS allowlist.
7. Tooling: **ESLint 9 + Prettier + Vitest + Supertest** (+ optional lint-staged).
8. Domain model: outline only — features in later changes.
9. **Create a `node-express-mongodb` skill before backend feature work.**

## Risks

- **Primary UX fork unratified** — MUI vs Tailwind+M3 tokens changes the entire frontend scaffold. MUST be decided in the proposal before design.
- **`@material/web` maintenance mode** — do not adopt it for this React greenfield (React interop + missing components + no M3 Expressive on web).
- **Backend skill gap** — no Node/Express/MongoDB skill in the registry; inconsistent patterns likely without creating one first.
- **No React/Vite/TanStack skill** — frontend conventions should be codified too, or drift will occur.
- **TDD not actually enabled** — installing Vitest/Supertest does not flip `tdd: true`; decide explicitly and update `openspec/config.yaml`.
- **MongoDB URI secrecy** — must never be committed or logged; redact in logger.
- **Scope creep** — feature work (booking, waitlist) must stay out; this change is scaffolding + infrastructure only.
- **Review budget** — the combined scaffold likely exceeds 400 changed lines; `sdd-tasks` should forecast this and consider chained/stacked PRs (backend scaffold vs frontend scaffold vs root tooling).

## Ready for Proposal

**Yes.** The user should confirm three points before `sdd-propose`:

1. **UI system fork:** Tailwind + M3 tokens (recommended, fidelity) vs MUI (speed-first) vs `@material/web` (not recommended).
2. **Workspaces:** npm workspaces (recommended) vs keeping two isolated folders vs Turborepo.
3. **TDD intent:** whether strict TDD should be enabled once Vitest/Supertest exist.
