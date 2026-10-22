# Exploration: Staff Panel (reception / coach / admin)

- **Change**: `staff-panel`
- **Artifact store**: `openspec`
- **Scope**: staff-facing UI under `/staff` plus the minimum backend deltas identified per slice.
- **Language**: English (project contract).
- **Constraints**: no passes/credits UI (deferred change), reuse the existing MUI v9 theme, no tokens in JS, auth only from `GET /auth/me`.

## Current State

Verified against the working tree in this session.

- **Staff shell exists as a placeholder.** `app/router.tsx` gates `/staff` with `RequireAuth → RequireRole allow={['reception','coach','admin']}` and mounts a lazy `StaffLayout` whose only child is a `PlaceholderPage`. `StaffLayout` is a padded `Box` with an overline label and `UserMenu` — no navigation, no role awareness.
- **Role vocabulary and helpers already exist.** `features/auth/roles.ts` exposes `ROLE_ORDER`, `hasAnyRole` (`super_admin` always passes), `highestRole`, `homePathForRoles` (`member → /member`, otherwise `/staff`) and `roleLabel`. `features/auth/types.ts` mirrors the backend role union.
- **Member area is complete and provides the patterns to copy.** `MemberLayout` owns app bar + `BottomNavigation`; `BookingPage` and `MisClasesPage` show the loading/empty/error/Toast conventions. Domain data modules are `features/{activities,sessions,bookings,waitlist}/{api,types,hooks}.ts`; `lib/query-keys.ts` is the key factory; `lib/api-client.ts` owns cookies, CSRF and refresh-once.
- **Theme is dark-only, token-driven.** `theme/theme.ts` uses `createTheme({ cssVariables: true, defaultColorScheme: 'dark', colorSchemes: { dark } })` and augments `theme.tokens = brandTokens` (`surfaceContainerLow/Lowest`, `outlineVariant`, `primaryContainer: '#FF6B00'`). Fonts: Space Grotesk (headline), Lexend (body), Material Symbols (icons). `MaterialSymbol` is the icon primitive.
- **Frontend stack**: React 19.3, react-router 8.4, TanStack Query 5.104, MUI 9.5.0, Vitest 5 + Testing Library + jsdom. `@mui/x-data-grid` is **not** installed.
- **Backend has more staff capability than the UI exposes.** Attendance, session rosters, waitlists, session generation, activity CRUD and invitations already exist with RBAC. What is missing is mostly *identity*: no user search, no user listing, and roster views return only `userId` ObjectIds.
- **There is no tenant module or tenant model.** Tenant settings cannot be built without a new backend module.
- **Backend tests** live in `delta-gim-backend/tests/{unit,integration}`; frontend tests in `delta-gim-front-end/tests`.

## Per-Role Jobs To Be Done

| Role | Daily job | What the UI must let them do | Data needed |
|---|---|---|---|
| `reception` | Front desk queue | Find today's sessions, open a session roster, check a member in, cancel a booking on behalf, look up a member | Today's agenda, roster **with member identity**, attendance mutation, optional member search |
| `coach` | Run a session | See my sessions for today/week, open roster, mark `attended` / `no_show`, see who is waitlisted | Agenda filtered by `coachId = me`, roster **with member identity**, waitlist roster |
| `admin` | Run the gym | Create/edit activities, build/patch/cancel the weekly schedule, invite staff, review invitations, (later) tenant settings | Activity CRUD, session CRUD + generate, invitation CRUD, staff listing (missing), tenant settings (missing) |
| `super_admin` | Cross-tenant operator | Everything above in the tenant they are acting in | Same as admin; frontend `hasAnyRole` already lets it through |

Key product finding: **reception and coach screens are not usable without member names.** A roster of Mongo ObjectIds cannot support check-in or attendance in a real queue. This is the single most important gap to decide early.

## Endpoint Gap Analysis

All paths are relative to `API_BASE_PATH` (default `/api`). "Auth" means any authenticated actor with a tenant.

### Staff-relevant endpoints that EXIST today

| Method | Path | Required role | Used by | Notes |
|---|---|---|---|---|
| `GET` | `/auth/me` | any auth | all | Session bootstrap; `roles`, `tenantId` |
| `GET` | `/activities?includeInactive=true` | any auth + tenant | admin | Staff may see inactive; members cannot |
| `GET` | `/activities/:id` | any auth + tenant | admin | |
| `POST` | `/activities` | `admin` | admin | Full template create |
| `PATCH` | `/activities/:id` | `admin` | admin | Partial update, `isActive` toggle |
| `DELETE` | `/activities/:id` | `admin` | admin | Soft delete |
| `GET` | `/sessions?from&to&activityId&coachId&includeCancelled` | any auth + tenant | all | Max 92-day range; `from`/`to` required |
| `GET` | `/sessions/:id` | any auth + tenant | all | Single occurrence |
| `POST` | `/sessions` | `admin`, `reception` | admin, reception | One-off occurrence; inherits activity defaults |
| `PATCH` | `/sessions/:id` | `admin`, `reception` | admin, reception | `startAt`, `coachId`, `capacity`, `timezone`, `location`, `zone` |
| `DELETE` | `/sessions/:id` | `admin`, `reception` | admin, reception | Cancel + cascade (`bookings → cancelled`, waitlist → expired) |
| `POST` | `/sessions/generate` | `admin`, `reception` | admin | Weekly materialization, idempotent via `generationKey` |
| `GET` | `/sessions/:id/bookings` | `reception`, `coach`, `admin` | reception, coach | Roster; **`userId` only, no name/email** |
| `GET` | `/sessions/:id/waitlist` | `reception`, `coach`, `admin` | reception, coach | FIFO with derived `position`; **`userId` only** |
| `PATCH` | `/sessions/:sessionId/bookings/:bookingId/attendance` | `reception`, `coach`, `admin` | reception, coach | `attended` / `no_show`; `409 SESSION_NOT_STARTED` before `startAt` |
| `DELETE` | `/bookings/:id` | owner, `reception`, `admin` | reception | Staff cancel-on-behalf is already allowed |
| `POST` | `/invitations` | `admin` | admin | Roles `member|reception|coach|admin` (no `super_admin`) |
| `GET` | `/invitations` | `admin` | admin | List invitations for the token tenant |
| `DELETE` | `/invitations/:id` | `admin` | admin | Revoke |

`super_admin` satisfies every tenant role gate, but still needs a `tenantId` (`requireTenant`).

### Staff capabilities that are MISSING

| Capability | Needed by | Gap | Suggested shape |
|---|---|---|---|
| Member identity on rosters | reception, coach | `BookingView` / `WaitlistEntryView` expose only `userId` | Enrich views with `member: { id, name, email }` in `listForSession` / waitlist roster (tenant-scoped lookup) |
| Member lookup / search | reception | No `/users` route or user service | `GET /users?search=&roles=member&limit=` (staff-only, tenant-scoped) |
| Staff listing (current team) | admin | Only invitations exist; active users are invisible | `GET /users?roles=reception,coach,admin` or a dedicated `/staff` list |
| Role/status management | admin | No route to change roles or disable a user | `PATCH /users/:id` (roles, status) with self-lockout guards |
| Coach picker data | admin | No endpoint lists tenant coaches | `GET /users?roles=coach` (same route as lookup) |
| Staff booking on behalf | reception | `POST /sessions/:sessionId/bookings` always uses the token actor; the spec forbids body-supplied identity | Distinct staff endpoint, e.g. `POST /sessions/:id/bookings/on-behalf` |
| Check-in before start | reception | Attendance is `409` before `startAt`; real desks check people in minutes early | Product decision: allow `reception`/`admin` within an N-minute pre-start window, or keep the rule |
| Tenant settings | admin | No tenant model, module, or route | New module in a separate change |
| Session/roster summary counts | all | Only per-session counts exist; a "today" dashboard would need N+1 roster calls | Derivable from agenda; avoid a new endpoint for now |

## Design Intent (interface-design pass)

- **Domain**: turnstile, front desk queue, floor coach, session block, roster, check-in, no-show, weekly grid, invitation.
- **Color world**: the existing dark gym surface (`#111316`) with orange `#FF6B00` as the only action accent; success/no-show states need semantic chips (use `tertiaryContainer` green for "checked in", `error` for "no-show", neutral for "booked"). No new palette.
- **Signature**: **the session block is the check-in station**. A horizontal "today rail" of session blocks; expanding a block reveals its roster inline, so reception/coach never leave the day view. This replaces the default "sidebar + table + modal" pattern.
- **Defaults rejected**: generic admin sidebar + DataGrid → role-aware `Drawer` + list/table with inline expansion; metric cards → the today rail and roster counts inside blocks; full-page create forms → `Dialog` forms kept next to the list they mutate.
- **Feel**: dense for admin at a desk, thumb-reachable for a coach on the gym floor. One shared surface treatment (`surfaceContainerLow` + `outlineVariant` border + radius from theme), no shadows.

## Approaches

### 1. Navigation / shell

| Approach | Pros | Cons | Effort |
|---|---|---|---|
| **A. `StaffLayout` with role-aware permanent `Drawer` (desktop) + temporary `Drawer` (mobile), `AppBar` + `UserMenu`** | Persists across staff routes; room for 5–7 destinations; role filtering is one array filter; matches admin/desk usage | Requires responsive drawer state; slightly more code than a bottom nav | Low–Med |
| B. Bottom navigation like `MemberLayout` | Consistent with the member area; smallest code | Caps at ~5 destinations; poor for dense admin tables | Low |
| C. Top `Tabs` in the existing `StaffLayout` | Minimal change | Breaks at 6 destinations; no room for grouping | Low |

**Recommendation: A.** Reuse `MemberLayout`'s sticky-`AppBar` + divider pattern, add a `Drawer` whose items are filtered by `hasAnyRole(roles, item.allow)`. Destinations: `Overview` (role default), `Desk` (reception, admin), `Schedule` (reception, coach, admin), `My sessions` (coach), `Activities` (admin), `Team` (admin). `super_admin` sees everything through `hasAnyRole`.

**Index route**: `<Navigate>` to the first permitted destination (admin → `/staff/activities`, coach → `/staff/schedule?mine=1`, reception → `/staff/desk`) instead of an empty dashboard. A real "Today" overview is deferred; it would add queries without a clear first-slice payoff.

**Coexistence with the member area**: `/member` keeps `RequireRole allow={['member']}` and `/staff` keeps its staff union, so a user holding both roles can reach both trees; `homePathForRoles` already sends the highest role to `/staff`. No change needed, but nested staff routes MUST repeat the role gate (`RequireRole` per route) so a coach typing `/staff/activities` is redirected instead of rendering a page whose queries return `403`.

### 2. Feature/module shape

| Approach | Pros | Cons | Effort |
|---|---|---|---|
| **Domain data modules extended + a `staff` UI feature** | Reuses `activities`/`sessions`/`bookings` hooks; mirrors the member split; future staff screens import the same modules | Some staff-only api functions (`includeInactive`, create/update/delete) join existing modules | Low |
| One `staff` feature with its own api/hooks | Isolated; no risk to member code | Duplicates session/activity contracts and query keys; two sources of truth | Med |
| Per-role features (`reception`, `coach`, `admin`) | Clear ownership | Very repetitive; shared shell/table components would be imported across features anyway | Med |

**Recommendation: extend `features/{activities,sessions,bookings}` with staff functions and add:**
- `features/staff/` — shell helpers (`nav.ts`), `pages/*`, `components/*`, `lib/*`.
- `features/team/` — invitations api/hooks/types (admin).
- `features/users/` — only when a user endpoint exists (member search, staff list).

Query keys to add: `activities.list({ includeInactive })`, `sessions.agenda(from, to, { includeCancelled, coachId })`, `sessions.detail(id)`, `bookings.roster(sessionId)`, `waitlist.roster(sessionId)`, `invitations.all()`.

### 3. First slice

| Candidate | Backend delta | Value | Reuse | Verdict |
|---|---|---|---|---|
| **Admin activity catalog CRUD** | **None** (all endpoints exist) | Unblocks the product: today no activity can be created through a UI | `useActivities`, `apiFetch`, Dialog form patterns | **Best first slice** |
| Admin weekly schedule | None if the coach picker is skipped; otherwise a coach-list endpoint | High once activities exist | Agenda query + session endpoints | Strong second slice |
| Admin invitations/team | None for invite/list/revoke; staff listing is missing | Medium (invites only) | New module | Good later slice |
| Coach roster + attendance | Roster member identity enrichment (small) | High for coaches | Roster endpoints + mutation | Needs the identity delta |
| Reception desk check-in | Roster identity + optional member search + attendance-window decision | Highest operational value, largest delta | Roster + attendance | Later slice |
| Tenant settings | Whole new backend module | Low for now | — | Defer to another change |

## Recommendation

Deliver `staff-panel` as **five chained slices**, ordered by dependency and smallest backend delta:

1. **S1 — Staff shell + admin activity catalog (frontend-only).** Role-aware `StaffLayout` (drawer + app bar + nested `RequireRole`), staff nav, `activities` staff api (`includeInactive`, create/update/soft-delete) and an Activities page with a list/table, create/edit `Dialog`, active toggle, delete confirm, Toast feedback. **Zero backend changes.** ≈350–500 lines.
2. **S2 — Admin weekly schedule (frontend-only if the coach picker is deferred).** Week navigation on `GET /sessions`, session detail, create/edit `Dialog`, cancel with reason, weekly `generate` form, `includeCancelled` toggle. Coach assignment deferred or added with the coach-list endpoint. ≈450–650 lines.
3. **S3 — Coach roster + attendance (small backend delta).** Enrich `BookingView` (and the waitlist view) with `member: { id, name, email }`; `My sessions` filtered by `coachId = user.id`; roster list with `attended` / `no_show` actions and optimistic updates. ≈350–500 lines + ~60 backend lines.
4. **S4 — Reception desk (small backend delta).** Today rail + session rosters using the S3 enrichment, check-in actions, cancel-on-behalf. Member search (`GET /users?search=`) and staff-on-behalf booking are **optional** and can be split out. Attendance pre-start window must be decided first.
5. **S5 — Admin team (frontend-only, invitations only).** Invite `Dialog`, invitation list with status chips, revoke. Staff listing/role management deferred until a user-management endpoint exists.

If the orchestrator prefers tighter artifacts, S1+S2 can stay as `staff-panel` and S3–S5 become separate changes (`coach-roster`, `reception-desk`, `staff-team`) that reuse the shell from S1.

**Backend-vs-frontend boundary**: S1 and S5 are frontend-only. S2 is frontend-only if coach assignment is omitted, otherwise it needs one read-only endpoint. S3 needs a roster-enrichment change. S4 depends on S3 plus product decisions on member search and the check-in window.

### Reuse vs new shared components

Reuse unchanged: `lib/api-client.ts`, `lib/query-client.ts`, `lib/query-keys.ts`, `features/auth/*` (`useAuth`, `hasAnyRole`, `RequireRole`, `UserMenu`), `theme/theme.ts` + `theme/tokens.ts`, `components/ui/MaterialSymbol.tsx`, `components/ui/Toast.tsx` + `describeMutationError`, `features/activities|sessions|bookings` data modules.

New shared staff components (only where used 2+ times):
- `StaffPageHeader` — title, subtitle, primary action slot.
- `DataTable` wrapper over MUI `Table` — header, empty state, loading skeleton rows, row actions slot.
- `ConfirmDialog` — destructive confirm with pending state.
- `StatusChip` — maps `session.status`, `booking.status`, `invitation.status` to semantic colors.
- `FormDialog` — `Dialog` + `DialogTitle/Content/Actions` + submit wiring.
- `EmptyState` — icon + copy + action (extracted from `MisClasesPage`).

### MUI 9 fit

| Need | MUI v9 component | Notes |
|---|---|---|
| Staff shell | `AppBar`, `Toolbar`, `Drawer`, `List`/`ListItemButton`, `IconButton`, `useMediaQuery` | Standard, already used by `MemberLayout` |
| Lists/rosters | `Table`, `TableHead/Body/Row/Cell`, `TableContainer` | Prefer over DataGrid for S1–S3 |
| Activity/session forms | `Dialog`, `TextField`, `Select`, `MenuItem`, `Switch`, `Button` | `Select` + `MenuItem` (not native select) per interface-design |
| Week navigation | `Tabs` or `ToggleButtonGroup` + `IconButton` | Reuse `DayCarousel` ideas |
| Status/labels | `Chip`, `Badge` | Color through palette/`theme.tokens`, not hard-coded hex |
| Feedback | `Snackbar` + `Alert` (`Toast`) | Reuse as-is |
| Loading | `Skeleton` | Table-row and card variants |
| Icons | `MaterialSymbol` | Keep `aria-hidden` for decorative icons |

**`@mui/x-data-grid`**: not installed; current version `9.16.0` is peer-compatible with `@mui/material ^9`. It is **not justified** for this change — tenant datasets are small (a week of sessions, a session roster), there is no sorting/pagination/virtualization requirement, and it adds a second MUI package plus a heavy lazy chunk against the 500 kB per-chunk bundle check. **Recommendation: MUI `Table` now; revisit DataGrid only if a future screen needs column management or server-side pagination.** If adopted later, lazy-load it in its own route chunk.

## Affected Areas

- `delta-gim-front-end/src/app/router.tsx` — nested `/staff` children, per-route `RequireRole`, lazy pages, index redirect.
- `delta-gim-front-end/src/layouts/StaffLayout.tsx` — replace the placeholder with drawer + app bar + role-filtered nav.
- `delta-gim-front-end/src/features/staff/` — **new**: `nav.ts`, `pages/{ActivitiesPage,SchedulePage,MySessionsPage,DeskPage,TeamPage}.tsx`, `components/*`, `lib/*`.
- `delta-gim-front-end/src/features/activities/{api,hooks,types}.ts` — add `includeInactive`, `createActivity`, `updateActivity`, `deleteActivity`.
- `delta-gim-front-end/src/features/sessions/{api,hooks,types}.ts` — add filters (`includeCancelled`, `coachId`), `getSession`, `createSession`, `updateSession`, `cancelSession`, `generateSessions`.
- `delta-gim-front-end/src/features/bookings/{api,hooks,types}.ts` — roster query + attendance mutation with optimistic update and invalidation.
- `delta-gim-front-end/src/features/team/` — **new** (invitations api/hooks/types), S5.
- `delta-gim-front-end/src/lib/query-keys.ts` — staff keys (see above).
- `delta-gim-backend/src/modules/bookings/bookings.schemas.ts` + `bookings.service.ts` — S3 roster enrichment (`member` summary).
- `delta-gim-backend/src/modules/users/` — **new**, only if S4 member search / S5 staff listing are approved.
- `delta-gim-backend/tests/integration/*` — extend roster tests for enrichment and RBAC.
- `delta-gim-front-end/tests/*` — new staff suites.

## Testing Strategy

Priority order (Vitest + Testing Library + jsdom, `tests/utils/renderWithProviders.tsx` for theme/query/auth):

1. **Role-gated routing (highest priority).** Extend `lazy-routes`/`RequireRole` coverage: each staff role renders only its permitted nav items; a direct URL to a forbidden page redirects; guest → `/login`; `super_admin` sees everything.
2. **Query composition.** Assert `GET /sessions` is called with the expected `from`/`to`/`includeCancelled`/`coachId` and that `GET /activities` passes `includeInactive=true` for admin.
3. **Pure helpers.** `staff/lib/nav.ts` (role → destinations, first permitted route), schedule week math (reuse `features/booking/lib/dates.ts`), status-chip mapping.
4. **Forms.** Activity create/edit validation (required name, duration ≥ 1, capacity ≥ 1, `#RRGGBB` color), server `409/400` error mapping to Toast, pending/disabled states.
5. **Mutations.** Attendance optimistic flip + rollback on `ApiError`, plus invalidation of the roster key; activity create/update invalidating `activities.all()`.
6. **Page states.** Loading skeletons, empty ("No activities yet"), error with retry, and roster rendering with member names (S3).
7. **Accessibility.** Navigation landmark + `aria-current`, table semantics (`scope="col"`), dialog focus trap and labelled title, icon-only buttons with `aria-label`.

Mock strategy: `vi.mock('../../src/features/<domain>/api')` for hook/page tests; `vi.stubGlobal('fetch')` only for `api-client`/integration-level tests. Do not stub cookies.

## Risks

- **Roster identity gap** — attendance/check-in UI cannot identify people from `userId` alone. Mitigate with the S3 enrichment (recommended) and do not ship opaque-id rosters.
- **Attendance before start** — the backend returns `409 SESSION_NOT_STARTED` before `startAt`; a reception check-in flow at the desk will hit this constantly. Needs an explicit product decision, possibly a small backend rule change (pre-start window for staff).
- **No user endpoints** — coach picker, member search and staff listing all depend on the same missing `/users` route. Scope them deliberately instead of growing the first slice.
- **Tenant settings have no backend** — do not render a settings page; there is no tenant model to persist to.
- **Review budget** — the full panel is well over 400 lines. Five chained slices keep each PR reviewable; do not merge S1–S3 into one PR.
- **Role drift between frontend and backend** — frontend guards are UX, not authorization. Every staff page must tolerate `403` from a query instead of crashing (show the error state).
- **Coach also a member** — `homePathForRoles` sends the highest role to `/staff`; a coach+member user can still reach `/member`, but should be offered a "Member view" link or the member nav will be orphaned.
- **Dark-only theme** — `colorSchemes` defines no light palette; any "staff light mode" request is a theme change, not a panel change.
- **Bundle budget** — adding DataGrid would create a large chunk; the per-chunk limit is 500 kB. Use `Table`.

## Ready for Proposal

**Yes.** Decisions to ratify before `sdd-propose` (recommended defaults in bold):

1. **First slice**: **staff shell + admin activity catalog (frontend-only)** vs coach attendance vs reception desk.
2. **Roster identity**: **approve the S3 backend enrichment (`member: {id,name,email}`)** vs add a generic `GET /users` first vs ship opaque ids (not recommended).
3. **Coach picker**: **defer coach assignment in S2** vs add `GET /users?roles=coach` in S2.
4. **Attendance check-in window**: **keep the post-start rule for now and flag a follow-up** vs allow staff check-in N minutes before `startAt` in S4.
5. **Reception member search**: **defer** (S4 does today-rail + roster) vs add `GET /users?search=` in S4.
6. **Staff booking on behalf**: **defer** to a follow-up; it needs a distinct endpoint because the current create path is self-scoped by design.
7. **Team page scope**: **invitations only (S5)** vs block on a staff-listing/role-management endpoint.
8. **Tenant settings**: **explicitly out of scope** (no tenant module exists).
9. **Change granularity**: **five chained PR slices inside `staff-panel`** vs splitting S3–S5 into separate changes.
10. **Table vs DataGrid**: **MUI `Table`** vs adding `@mui/x-data-grid@9.16`.
