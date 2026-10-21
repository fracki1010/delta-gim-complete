# Exploration: Member Booking UI (Reservar)

- **Change**: `booking-ui`
- **Artifact store**: `openspec`
- **Scope**: frontend only (`delta-gim-front-end/`). No backend changes.
- **Language**: English (per project contract).
- **Reference**: mobile-first dark screen, orange accent `#FF6B00`, Space Grotesk + Lexend, Material Symbols.

## Current State

Verified by reading the code in this session.

- **Shell**: `app/router.tsx` builds a `createBrowserRouter` table. The member area lives at `/member`, gated by `RequireAuth` → `RequireRole allow={['member']}` → lazy `MemberLayout`. The member index is a `PlaceholderPage` ("Member routes land here."). `RootLayout` renders a top header; `MemberLayout` currently renders only a padded `Box` plus `UserMenu`.
- **Theme**: `theme/theme.ts` builds MUI v9 `createTheme` with `cssVariables: true`, `defaultColorScheme: 'dark'`, and augments the theme with `theme.tokens` = `brandTokens`. Tokens already expose the exact reference palette (`primaryContainer: '#FF6B00'`, dark surface hierarchy) and fonts (`headline` Space Grotesk, `body` Lexend, `icon` Material Symbols). `index.html` loads both fonts + Material Symbols; `global.css` defines `.material-symbols-outlined`. **No new design system is needed — the tokens are already the reference.**
- **Data layer**: `lib/api-client.ts` (`apiFetch<T>` — `credentials: 'include'`, CSRF header on mutations, refresh-once-on-401, normalized `ApiError` with `status`/`code`). `lib/query-client.ts` (defaults: `staleTime 30s`, `gcTime 5min`, `retry 1`, `refetchOnWindowFocus false`, mutation `retry 0`). `lib/query-keys.ts` is a centralized factory currently holding only `health` and `auth.current`.
- **Auth**: `features/auth/context.tsx` + `hooks.ts` expose `useAuth()` → `{ user, roles, isAuthenticated, isLoading, login, logout }`. `AuthUser` has `displayName`, `avatarUrl`, `roles`, `tenantId`. There is an `initialUser` test seam. `UserMenu` already renders avatar + logout.
- **Feature pattern**: `features/{auth,health}/{api.ts,hooks.ts,types.ts}` with pages under `features/*/pages/`. Route modules are lazy-loaded; guards stay eager.
- **Tests**: Vitest + jsdom (`tests/**/*.test.{ts,tsx}`, `tests/setup.ts`). Each test file re-declares a `renderAt` helper wiring `ThemeProvider` + `QueryClientProvider(createQueryClient())` + `AuthProvider(initialUser)` + `createMemoryRouter(routes)`. Fetch is mocked with `vi.stubGlobal('fetch', ...)` or by `vi.mock`-ing a feature api module.
- **No shared test util, no Storybook, no Tailwind.** Styling is `sx` / `styled` over MUI components.

### Backend contracts the screen consumes (verified)

All paths are relative to `/api`. Mutations require the CSRF header (already handled by `apiFetch`).

| Method | Path | Response | Notes |
|---|---|---|---|
| `GET` | `/activities` | `{ activities: ActivityView[] }` | Members receive `isActive: true` only. |
| `GET` | `/sessions?from=&to=&activityId=&coachId=&includeCancelled=` | `{ sessions: SessionView[] }` | `from`/`to` required; date-only includes the whole day; sorted by `startAt`; max 92 days. |
| `POST` | `/sessions/:sessionId/bookings` | `201 { booking }` | `409 SESSION_FULL / ALREADY_BOOKED / SESSION_STARTED / SESSION_CANCELLED`. |
| `DELETE` | `/bookings/:id` | `204` | Cancels; may promote a waiter server-side. |
| `GET` | `/bookings/me?status=&from=&to=` | `{ bookings: BookingView[] }` | Newest first. |
| `POST` | `/sessions/:sessionId/waitlist` | `201 { waitlistEntry, position }` | `409 SESSION_AVAILABLE / ALREADY_WAITLISTED / ALREADY_BOOKED`. |
| `GET` | `/waitlist/me` | `{ waitlist: WaitlistEntryView[] }` | |
| `DELETE` | `/waitlist/:id` | `204` | |

Key view fields:

- `ActivityView`: `id`, `name`, `category` (`cross | cycle | other`), `durationMinutes`, `defaultCapacity`, `color?` (`#RRGGBB`), `icon?` (Material Symbols name), `location?`, `zone?`.
- `SessionView`: `id`, `activityId`, `coachId: string | null`, `startAt` (ISO UTC), `endAt`, `timezone` (IANA), `capacity`, `bookedCount`, `availableSpots`, `location?`, `zone?`, `status`, `source`. **No activity summary and no coach name.**
- `BookingView`: `id`, `sessionId`, `userId`, `status` (`booked | cancelled | attended | no_show`), `bookedAt`, `cancelledAt?`.
- `WaitlistEntryView`: `id`, `sessionId`, `status` (`waiting | promoted | cancelled | expired`), `joinedAt`, `position?`.

### Two backend data gaps (frontend-only constraints)

1. **Coach identity is not exposed.** `SessionView` carries only `coachId`; there is no `GET /users/:id` or coach endpoint for members, and `ActivityView.defaultCoachId` is an id with no name. The reference's "coach avatar initial + name" **cannot be rendered from current data**.
2. **Waitlist depth is not exposed in the agenda.** `SessionView` has no waiting count, so the reference's "sold out + N waiting" number **cannot be rendered**. The only waitlist data is the member's own `GET /waitlist/me`.

Both are surfaced as options below; the default recommendation is to render a neutral placeholder and file a follow-up backend change (`booking-agenda-enrichment`).

## Affected Areas

- `delta-gim-front-end/src/app/router.tsx` — replace the `/member` placeholder index with the booking route; add a `my-classes` route placeholder; keep lazy loading + member guard.
- `delta-gim-front-end/src/layouts/MemberLayout.tsx` — evolve into the mobile-first app shell (header + bottom nav); the current padded Box + `UserMenu` is the starting point.
- `delta-gim-front-end/src/lib/query-keys.ts` — add `activities`, `sessions`, `bookings`, `waitlist` keys to the factory.
- `delta-gim-front-end/src/features/activities/` — **new** (`api.ts`, `types.ts`, `hooks.ts`).
- `delta-gim-front-end/src/features/sessions/` — **new** (agenda api/hooks/types).
- `delta-gim-front-end/src/features/bookings/` — **new** (my-bookings + book/cancel mutations).
- `delta-gim-front-end/src/features/waitlist/` — **new** (my-waitlist + join/leave mutations).
- `delta-gim-front-end/src/features/booking/` — **new** UI feature: `pages/BookingPage.tsx`, `components/*`, `lib/{availability.ts,dates.ts}`.
- `delta-gim-front-end/src/components/ui/MaterialSymbol.tsx` — **new** tiny helper (the inline `<span className="material-symbols-outlined">` pattern is already repeated in `UserMenu`).
- `delta-gim-front-end/src/theme/tokens.ts` — **optional** additive semantic tokens (success/warning for availability states); reuse existing tokens first.
- `delta-gim-front-end/tests/` — **new** suites + an optional shared `renderWithProviders` helper.
- Reused unchanged: `lib/api-client.ts`, `lib/query-client.ts`, `features/auth/*`, `theme/theme.ts`, `components/auth/UserMenu.tsx`, `PlaceholderPage`.

## Investigation & Decisions

### 1. Screen structure and feature modules

The screen is one cohesive member page composed of small pieces. Split the **data layer** by backend domain (reusable by a future staff UI and by "Mis Clases") and keep the **UI composition** in one `booking` feature.

| Approach | Pros | Cons | Complexity |
|---|---|---|---|
| One `booking` module holding everything | Fewest files; cohesive | Data hooks not reusable by staff/my-classes; mixes API and UI concerns | Low |
| **Domain data modules (`activities`/`sessions`/`bookings`/`waitlist`) + a `booking` UI feature** | Mirrors backend domains; hooks reusable; clear ownership; matches existing `api/types/hooks` pattern | Slightly more files; the booking page imports across four modules | Low–Med |
| Four full feature modules each with their own pages | Strong isolation | Pages only exist for booking; premature structure | Med |

**Recommendation: domain data modules + `booking` UI feature.** Shape:

```
features/activities/{api.ts,types.ts,hooks.ts}
features/sessions/{api.ts,types.ts,hooks.ts}
features/bookings/{api.ts,types.ts,hooks.ts}          # list + book/cancel mutations
features/waitlist/{api.ts,types.ts,hooks.ts}          # list + join/leave mutations
features/booking/
  pages/BookingPage.tsx
  components/{GreetingCard,DayCarousel,ActivityFilterPills,ClassCard,AvailabilityBadge,WhatsAppBanner,BottomNav}.tsx
  lib/{availability.ts,dates.ts}
```

**Layout vs page ownership.** The header and bottom nav are chrome shared across member screens ("Reservar", "Mis Clases", "Coach", "Ayuda").

| Approach | Pros | Cons | Complexity |
|---|---|---|---|
| **`MemberLayout` owns header + bottom nav; page owns greeting/carousel/filters/cards** | Nav persists across member routes; no remount; standard layout pattern | Header subtitle must be configurable per route | Low |
| Page owns everything including nav | Self-contained | Nav remounts on every route; duplicated chrome | Low |

**Recommendation: `MemberLayout` owns the app bar and bottom nav.** Header subtitle can be derived from the active route (a small route→title map) so "Reservar" shows on the booking screen. The greeting, month label, day carousel, filter pills, class list, and WhatsApp banner are page-level content. `MemberLayout` stays lazy-loaded exactly as today.

### 2. Data fetching and query keys

Add to `lib/query-keys.ts`:

```ts
activities: { all, list: (params?) => [...] },
sessions:   { all, agenda: (range) => [...] },
bookings:   { all, mine: (filters?) => [...] },
waitlist:   { all, mine: () => [...] },
```

Queries: `useActivities()`, `useAgenda(range)`, `useMyBookings()`, `useMyWaitlist()`.

**Avoiding refetch storms when switching days/filters — fetch one week, filter client-side.**

| Approach | Pros | Cons | Complexity |
|---|---|---|---|
| One query per selected day | Smallest payload | New request per day tap; cache churn; visible flicker | Low |
| **One agenda query for the visible week; day + activity filters applied client-side** | Zero requests on day/filter taps; instant feel; matches "Semana en curso" | Larger payload (a week of sessions) — trivial at gym scale | Low–Med |
| Server-side filtering via `activityId` + per-day ranges | Backend does the work | Refetch per filter/day change; more round-trips | Med |

**Recommendation: one `useAgenda({ from: weekStart, to: weekEnd })` query keyed by the week.** `selectedDate` and `selectedActivityId` are local component state; the rendered list is `sessions.filter(byDay).filter(byActivity)`. When the month/week navigation moves beyond the loaded week, the query key changes and TanStack fetches the new week (cached per week). Use `placeholderData: keepPreviousData` so week switches don't flash empty.

`staleTime`: keep agenda at the global `30s`; raise `activities` to ~5 min (catalog changes rarely) via a per-query override. Prefetch the adjacent week on idle is an optional polish.

### 3. Mutations and optimistic UI

| Operation | Endpoint | Recommendation |
|---|---|---|
| Book | `POST /sessions/:sessionId/bookings` | **Optimistic** — the "1-tap delight" |
| Cancel | `DELETE /bookings/:id` | **Optimistic** |
| Join waitlist | `POST /sessions/:sessionId/waitlist` | **Invalidate-and-refetch** (server derives `position`) |
| Leave waitlist | `DELETE /waitlist/:id` | **Optimistic** (simple removal) |

**Optimistic book flow** (`useBookMutation`): `onMutate` cancels in-flight agenda + my-bookings queries, snapshots previous data, decrements `availableSpots`/increments `bookedCount` on the target session in the agenda cache, and prepends an optimistic booking to `bookings/me`. `onError` restores the snapshot and surfaces a toast mapped from `ApiError.code`. `onSettled` invalidates `sessions` + `bookings`. Disable the button while `isPending` to prevent double-tap (the backend would return `409 ALREADY_BOOKED`).

**Waitlist join**: no optimistic mutation because `position` is server-derived and the agenda does not show waitlist depth; show a pending spinner on the button, then invalidate `waitlist/me` and `sessions`. Surface the returned `position` in a toast ("You're #3 on the waitlist").

**Error mapping** (member-facing copy): `SESSION_FULL` → "This class just filled up", `ALREADY_BOOKED` → "You're already booked", `SESSION_STARTED` → "This class already started", `SESSION_AVAILABLE` → "A spot opened — book instead", `ALREADY_WAITLISTED` → "You're already on the waitlist". Keep all such strings in English.

### 4. Availability badge logic

A pure helper in `features/booking/lib/availability.ts`:

```ts
type AvailabilityState = 'free' | 'last' | 'soldOut';
const LAST_SPOTS_THRESHOLD = 3; // product constant

getAvailabilityState(session): 
  availableSpots <= 0                → 'soldOut'   // "Sold out"
  0 < availableSpots <= THRESHOLD    → 'last'      // "Last N spots"
  otherwise                          → 'free'      // "N spots free"
```

- `soldOut` renders the waitlist button instead of book.
- The `N waiting` count is **not available** (gap #2) → render "Sold out" only, or a neutral "Join waitlist".
- Threshold is a product decision; keep it a single exported constant so it is trivially tunable.

### 5. Filtering (day carousel + activity pills)

- **Day carousel** drives `selectedDate` (local state) over the already-fetched week; no request.
- **Activity pills** ("Todas (n)" + one per activity) filter by `selectedActivityId` client-side. The backend supports `activityId` server-side, but with the week already loaded, client filtering avoids a refetch and keeps the tap instant. The pill count `(n)` = number of sessions for that activity in the loaded week.
- Pills are per **activity** (join `session.activityId` → `ActivityView`). If the product wants per **category** (`cross/cycle/other`), the same client-side join supports it; this is a copy/config decision for the spec phase.

### 6. Reusable components — MUI mapping

| Reference element | MUI v9 building block | Custom? |
|---|---|---|
| Header (logo, subtitle, bell+dot, avatar) | `AppBar`/`Toolbar`, `IconButton`, `Badge`, `Avatar` (reuse `UserMenu`) | Light wrapper |
| Greeting card | `Card`/`Paper` + `Typography` | `GreetingCard` |
| Month label + "Semana en curso" | `Typography` | inline |
| Day carousel chips | `Chip` (selected = `color="primary"`) in a horizontal `Stack` | `DayCarousel` |
| Activity filter pills | `Chip` group | `ActivityFilterPills` |
| Class card | `Card` + `CardContent` + `Chip` + `Button` + `Avatar` | `ClassCard` |
| Availability badge | `Chip` (color by state) | `AvailabilityBadge` |
| Book / waitlist button | `Button` (primary/outlined) | inline |
| WhatsApp banner | `Paper`/`Button` link | `WhatsAppBanner` |
| Bottom nav | `BottomNavigation` + `BottomNavigationAction` (verify availability in MUI 9; fall back to a custom `Box` nav if not exported) | `BottomNav` |
| Loading | `Skeleton` (card-shaped) | inline |
| Toast | `Snackbar` + `Alert` | inline or a small provider |
| Icons | `span.material-symbols-outlined` | `MaterialSymbol` helper |

**Design-phase task**: confirm `BottomNavigation`/`BottomNavigationAction` are exported by `@mui/material@9.5`; if not, implement `BottomNav` as a `Box`/`Button` composition. Keep all styling in `sx` using `theme.tokens` / palette — no new design system.

### 7. State and UX details

- **Loading**: `Skeleton` class cards while activities/agenda load; keep the shell (header/nav) mounted.
- **Empty**: no sessions in the selected day/week → "No classes scheduled" with guidance to try another day; reset the activity filter when it yields nothing.
- **Error**: per-query error state with a retry (`refetch`); map `ApiError.code` to member-facing copy.
- **Disabled/stale**: disable book/waitlist while pending; treat sessions whose `startAt <= now` as not bookable (hide the action).
- **Toast feedback**: `Snackbar` on mutation success/failure; reuse one pattern across book/cancel/waitlist.
- **Role-gating**: the `/member` tree is already member-only via `RequireRole(['member'])` (`super_admin` passes). The booking screen assumes a member actor; no additional gate needed.

### 8. The passes pill (deferred backend)

| Option | Pros | Cons |
|---|---|---|
| **Hide the pill; show greeting + subtitle only** | Honest; no dead UI; smallest scope | Loses a reference element |
| Static non-interactive placeholder ("Passes coming soon") | Preserves layout rhythm | Implies a feature that doesn't exist; may confuse |
| Feature-flag the pill off until `passes-and-credits` lands | Clean future path | Extra flag for a trivial element |

**Recommendation: hide the pill now.** Render "¡Hola, {displayName}!" + subtitle from `useAuth()`. Re-introduce the pill in the future `passes-and-credits` change, which will add the passes endpoint. Do **not** fake pass counts from capacity data.

### 9. Scope split

Rough estimate: shell + agenda read-only + components + tests ≈ 700–1,000 lines; booking/waitlist mutations + optimistic UI + tests ≈ 400–600; "Mis Clases" (my bookings + my waitlist + cancel) ≈ 300–500. Total ≈ 1,500–2,000+ lines, well over the **400-line** review budget.

**Recommendation: chained slices inside `booking-ui`, with "Mis Clases" as a separate follow-up change.**

1. **Slice 1 — shell + agenda (read-only)**: `MemberLayout` header/bottom nav, query keys + `activities`/`sessions` data modules, `BookingPage` with greeting, day carousel, activity pills, class cards, availability badge, skeletons/empty/error. No mutations. Independently demoable.
2. **Slice 2 — booking + waitlist mutations**: `bookings`/`waitlist` data modules, book/cancel/join/leave mutations, optimistic updates, toasts. Depends on Slice 1.
3. **Follow-up change `my-classes`** (separate): my bookings + my waitlist list/cancel. The bottom-nav "Mis Clases" destination renders a placeholder until then.

If the orchestrator requires one PR per slice, Slice 1 and Slice 2 are the two deliverable work units.

### 10. Testing strategy

Vitest + Testing Library + jsdom, reusing the existing `renderAt` composition (extract a shared `tests/utils/renderWithProviders.tsx` to remove duplication).

- **Pure logic (fast)**: `availability.ts` (free/last/soldOut boundaries incl. 0 and threshold), `dates.ts` (week range, day chips, day grouping in the session's `timezone`).
- **Component**: `DayCarousel` (selection + a11y), `ActivityFilterPills` (filter callback), `AvailabilityBadge` (three states), `ClassCard` (renders book vs waitlist by availability; coach/zone placeholders).
- **Page states**: `BookingPage` loading (skeletons), empty, error (retry), populated — with `fetch` mocked.
- **Mutations**: render a consumer with a mocked `bookings`/`waitlist` api module; assert the optimistic cache update and rollback on a thrown `ApiError`, plus the toast.
- **Router**: extend `lazy-routes.test.tsx` to assert `/member` renders the booking screen for a member and not for a guest.

Mock strategy: `vi.stubGlobal('fetch', ...)` for page-level integration; `vi.mock('../src/features/<domain>/api')` for hook-level tests. Do not read cookies/tokens in tests — `apiFetch` already owns auth.

## Recommendation

Build `booking-ui` as a **member-only, mobile-first screen on the existing MUI v9 theme and member router**, split into **two chained slices**. Use **domain data modules** (`activities`, `sessions`, `bookings`, `waitlist`) plus a `booking` UI feature; fetch **one week of agenda per query** and filter days/activities **client-side**; make **book/cancel optimistic** and **waitlist join/leave invalidate-and-refetch**; map `availableSpots` to three badge states with a tunable threshold; **hide the passes pill**; and **render neutral placeholders for coach name and waitlist depth** because the backend does not expose them. No new design system, no new data library, no backend changes.

## Risks

- **Coach name/avatar unavailable** (no user endpoint) → the reference card cannot be fully reproduced. Mitigate with a placeholder + follow-up `booking-agenda-enrichment` backend change.
- **Waitlist depth unavailable** in the agenda → "sold out + N waiting" cannot render; show "Sold out" only, or the member's own position from `waitlist/me`.
- **Timezone grouping**: sessions carry their own IANA `timezone`; the gym timezone is not exposed. Group days with `Intl.DateTimeFormat` against the session `timezone` (no new dependency) and flag if a single gym timezone is later added.
- **Optimistic drift**: book/cancel optimistic edits can desync if the server promotes a waiter or rejects; always invalidate on settle and handle `409` codes with rollback + toast.
- **MUI 9 component availability**: `BottomNavigation` may not be exported in MUI v9; verify in design and fall back to a custom nav.
- **Scope size**: full screen exceeds the 400-line budget; deliver as two chained slices or review quality drops.
- **Double-tap / concurrency**: guard buttons with `isPending`; the backend is atomic but the UI must not fire duplicate requests.
- **Accessibility**: custom chips/nav/cards must keep keyboard focus, roles, and `aria-*` correct (MUI helps; the custom `MaterialSymbol` must be `aria-hidden`).

## Ready for Proposal

**Yes**, with these decisions to ratify before `sdd-propose`:

1. **Scope split**: adopt the two chained slices + a separate `my-classes` follow-up (recommended), or one change/one PR.
2. **Passes pill**: hide it until `passes-and-credits` (recommended) vs a static placeholder.
3. **Coach + waitlist-depth gaps**: accept neutral placeholders now (recommended) and file `booking-agenda-enrichment`, vs block on a backend change.
4. **Filter granularity**: activity-level pills (recommended) vs category-level (`cross/cycle/other`).
