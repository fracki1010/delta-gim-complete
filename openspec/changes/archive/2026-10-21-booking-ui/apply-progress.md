# Apply Progress: Member Booking UI

## Batches

- Change: `booking-ui`
- Slice 1 — **Shell + Read-Only Agenda (PR 1)** — Mode: Standard (Strict TDD off; tests additive) — Branch: `feat/booking-ui-1-shell-agenda` — Base: `main`
- Slice 2 — **Booking + Waitlist Mutations (PR 2)** — Mode: Standard (Strict TDD off; tests additive) — Branch: `feat/booking-ui-2-mutations` — Base: `feat/booking-ui-1-shell-agenda`
- Slice 3 — **Mis Clases (PR 3)** — Mode: Standard (Strict TDD off; tests additive) — Branch: `feat/booking-ui-3-mis-clases` — Base: `feat/booking-ui-2-mutations`
- Delivery: force-chained / stacked-to-main; local commits only (no remote, no PR)

## Batch 1 — Shell + Read-Only Agenda (PR 1)

### Completed Tasks

- [x] 1.1 Extended `src/lib/query-keys.ts` with `activities`, `sessions.agendaAll/agenda`, `bookings.mineAll/mine`, `waitlist.mine`.
- [x] 1.2 Created `src/features/activities/{types,api,hooks}.ts` (`GET /activities`, 300s stale).
- [x] 1.3 Created `src/features/sessions/{types,api,hooks}.ts` (date-only `from`/`to`, 30s stale, `keepPreviousData`).
- [x] 1.4 Created `src/features/booking/lib/availability.ts` (`LAST_SPOTS_THRESHOLD = 3`, `getAvailabilityState`).
- [x] 1.5 Created `src/features/booking/lib/dates.ts` (`toDateKey`, `startOfWeek`, `buildWeekDays`, `resolveAgendaTimeZone`, `groupSessionsByDay`, chip/month formatters).
- [x] 1.6 Added `src/components/ui/MaterialSymbol.tsx` using `theme.tokens.font.icon`.
- [x] 1.7 Created `GreetingCard`, `DayCarousel`, `ActivityFilterPills`, `ClassCard`, `AvailabilityBadge`, `WhatsAppBanner` (plus `ClassCardSkeleton`).
- [x] 1.8 Created `BookingPage.tsx` with one weekly query, client-side day/category filters, skeletons, empty state, retryable error, no actions after start, no passes pill, neutral coach placeholder.
- [x] 1.9 Rewrote `MemberLayout.tsx` with AppBar (identity, avatar menu, route subtitle) and mounted BottomNavigation.
- [x] 1.10 Added lazy `BookingPage` at the `/member` index under the existing member guard.
- [x] 1.11 Added `tests/utils/renderWithProviders.tsx`, availability thresholds (0/1/3/4/negative), week/DST keys, filter-without-refetch, and page states.
- [x] 1.12 Extended `tests/lazy-routes.test.tsx`: member renders booking, guest is redirected to login.

### Files Changed

| File | Action | What Was Done |
|------|--------|---------------|
| `src/lib/query-keys.ts` | Modified | Added activities, sessions, bookings, waitlist key factories |
| `src/features/activities/{types,api,hooks}.ts` | Created | Activity catalog types, `GET /activities`, query hook |
| `src/features/sessions/{types,api,hooks}.ts` | Created | Session types, agenda API, weekly query hook |
| `src/features/booking/lib/availability.ts` | Created | Availability thresholds and copy |
| `src/features/booking/lib/dates.ts` | Created | Pure `Intl` date keys, week building, grouping, labels |
| `src/components/ui/MaterialSymbol.tsx` | Created | Theme-token icon primitive |
| `src/features/booking/components/*.tsx` | Created | Greeting, day carousel, filter pills, class card, badge, WhatsApp banner |
| `src/features/booking/pages/BookingPage.tsx` | Created | Reservar agenda screen and states |
| `src/layouts/MemberLayout.tsx` | Modified | AppBar chrome + persistent bottom navigation |
| `src/app/router.tsx` | Modified | Lazy booking index; Mis Clases/Coach/Ayuda destinations |
| `tests/utils/renderWithProviders.tsx` | Created | Shared provider harness |
| `tests/availability.test.ts`, `tests/dates.test.ts`, `tests/booking-page.test.tsx` | Created | Helper/state coverage |
| `tests/lazy-routes.test.tsx` | Modified | Member booking route and guest block |

## Batch 2 — Booking + Waitlist Mutations (PR 2)

### Completed Tasks

- [x] 2.1 Created `src/features/bookings/{types,api,hooks}.ts` — `POST /sessions/:sessionId/bookings`, `GET /bookings/me`, `DELETE /bookings/:id`.
- [x] 2.2 Created `src/features/waitlist/{types,api,hooks}.ts` — `POST /sessions/:sessionId/waitlist`, `GET /waitlist/me`, `DELETE /waitlist/:id`.
- [x] 2.3 Optimistic book/cancel — cancels `agendaAll`/`mineAll`, snapshots via `getQueriesData`, adjusts `availableSpots`/`bookedCount`, prepends the booking, restores on error, invalidates on settle.
- [x] 2.4 Join waitlist as invalidate-and-refetch (server `position` shown in the toast); leave invalidates the waitlist only.
- [x] 2.5 Added `src/components/ui/Toast.tsx` with the `SESSION_FULL`, `ALREADY_BOOKED`, `SESSION_STARTED`, `SESSION_CANCELLED`, `SESSION_AVAILABLE`, `ALREADY_WAITLISTED` copy map.
- [x] 2.6 Wired book/waitlist into `ClassCard`/`BookingPage`; sold-out offers waitlist; started sessions hide actions.
- [x] 2.7 Added mutation tests: optimistic apply/rollback, waitlist invalidation, toast/error-code mapping, and disabled pending states.

### Files Changed

| File | Action | What Was Done |
|------|--------|---------------|
| `src/features/bookings/{types,api,hooks}.ts` | Created | Booking types, book/list/cancel API, `useMyBookings`, optimistic `useBookSession`/`useCancelBooking` |
| `src/features/waitlist/{types,api,hooks}.ts` | Created | Waitlist types, join/list/leave API, `useMyWaitlist`, `useJoinWaitlist` (invalidate-and-refetch), `useLeaveWaitlist` |
| `src/components/ui/Toast.tsx` | Created | Snackbar+Alert toast and `describeMutationError` code map |
| `src/features/booking/components/ClassCard.tsx` | Modified | Booked state + 1-tap Book / Join waitlist actions, pending disable |
| `src/features/booking/pages/BookingPage.tsx` | Modified | My-bookings query, mutation wiring, toast state, per-session pending |
| `tests/booking-mutations.test.tsx` | Created | Optimistic apply/rollback, waitlist refetch, page actions, error mapping |

### Verification

| Command | Result |
|---------|--------|
| `npm test` | 14 files / 80 tests passed |
| `npm run typecheck` | Passed |
| `npm run lint` | Passed |
| `npm run build` | Passed, bundle-size check passed |

### Deviations from Design

1. **"Booking…" label over the optimistic "Booked" state.** While a book request is in flight the action shows `Booking…` (disabled) instead of immediately `Booked`, so the tap visibly does something; once it settles the optimistic `Booked` state shows.
2. **Cancel hook is implemented and unit-tested but has no UI in this slice.** Slice 3 (Mis Clases) consumes `useCancelBooking`; the hook lives here because task 2.3 owns the optimistic contract.
3. **Source line count above the ~300 estimate.** Slice 2 source is ~434 changed lines (340 new modules + 94 modified), plus ~340 test lines. The volume comes from two data modules, two optimistic mutations with snapshot/rollback helpers, the toast, and the wiring. Scope remains one autonomous slice.

## Batch 3 — Mis Clases (PR 3)

### Completed Tasks

- [x] 3.1 Created `src/features/my-classes/pages/MisClasesPage.tsx` from `useMyBookings` + `useMyWaitlist`, with skeleton, retryable error, and empty state linking to Reservar.
- [x] 3.2 Wired `useCancelBooking` (`{bookingId, sessionId}`) and `useLeaveWaitlist` (`entryId`) with pending labels; the existing hooks own the optimistic agenda/bookings updates and waitlist invalidation.
- [x] 3.3 Added the lazy `MisClasesPage` route at `/member/mis-clases`; the `MemberLayout` destination already existed from slice 1.
- [x] 3.4 Added list/empty/cancel/leave/error tests and extended the lazy-route guard coverage.

### Files Changed

| File | Action | What Was Done |
|------|--------|---------------|
| `src/features/my-classes/pages/MisClasesPage.tsx` | Created | Bookings + waitlist lists, session/activity join, status chips, cancel/leave actions, skeleton/empty/error states, toast feedback |
| `src/app/router.tsx` | Modified | Lazy `MisClasesPage` replaces the mis-clases placeholder under the member guard |
| `tests/mis-clases.test.tsx` | Created | Lists, empty state, cancel DELETE, leave pending disable, retryable error |
| `tests/lazy-routes.test.tsx` | Modified | Member Mis Clases route renders; guest is redirected to login |

### Verification

| Command | Result |
|---------|--------|
| `npm test` | 15 files / 87 tests passed |
| `npm run typecheck` | Passed |
| `npm run lint` | Passed |
| `npm run build` | Passed, bundle-size check passed (`MisClasesPage` chunk 5.04 kB / 2.04 kB gzip) |

### Deviations from Design

1. **Session details joined from a 92-day agenda window.** `GET /bookings/me` and `GET /waitlist/me` return only `sessionId`, so the page reuses the existing `useAgenda` hook (current week → +91 days) to resolve time, location, and activity. Bookings outside that window render a neutral "Class details unavailable" row instead of extra requests, honoring the no-new-backend-calls constraint.
2. **Only active rows are listed.** Bookings render when `status === 'booked'` and waitlist entries when `status === 'waiting'`; history statuses stay out of the actionable list. Waitlist position is not fabricated (the backend omits it on `/waitlist/me`).
3. **Source/test volume above the ~250 estimate.** Slice 3 is ~315 page lines plus ~260 test lines. Scope remains one autonomous slice; tests are additive.

## Workload / PR Boundary (PR 2)

- Mode: chained PR slice (PR 2 of 3)
- Work unit: booking + waitlist mutations
- Boundary: PR 1 read-only agenda → 1-tap book, optimistic rollback, waitlist join/leave with toast feedback; no Mis Clases UI
- Review budget impact: larger than planned; review data modules (bookings/waitlist/Toast) separately from the ClassCard/BookingPage wiring
- Rollback: revert this slice; the agenda returns to read-only with no backend impact

## Workload / PR Boundary (PR 3)

- Mode: chained PR slice (PR 3 of 3)
- Work unit: Mis Clases list and cancel/leave actions
- Boundary: PR 2 mutations → bookings/waitlist lists, cancel/leave, and empty state at `/member/mis-clases`; no backend or design-system changes
- Review budget impact: ~315 page lines plus ~260 test lines; review the page and its test file as one unit
- Rollback: revert this slice; `/member/mis-clases` falls back to the placeholder and the nav destination still exists
- Chain state: branch `feat/booking-ui-3-mis-clases` stacked on `feat/booking-ui-2-mutations`; local commits only

## Post-Verify Remediation (verify-report CRITICAL findings)

Applied to the `frontend-shell` delta after the first verification FAIL. No production behavior changed; the gap was test coverage plus the repo format gate.

### Completed Items

- [x] Added Member App Shell Chrome tests in `tests/lazy-routes.test.tsx`:
  - chrome persists across member routes (Reservar → Mis Clases via the bottom nav, asserting the same AppBar and nav DOM nodes stay mounted and Mis Clases becomes selected);
  - header subtitle tracks the active destination (`Reservar` → `Mis Clases`);
  - Coach (`/member/coach`) and Ayuda (`/member/ayuda`) render inside the member layout with their destination marked selected.
- [x] Ran `npm run format`; the 7 previously flagged files plus the updated test file are now Prettier-clean.
- [x] No placeholder route was needed: the Coach/Ayuda `PlaceholderPage` routes already existed from slice 1.

### Files Changed

| File | Action | What Was Done |
|------|--------|---------------|
| `tests/lazy-routes.test.tsx` | Modified | Added chrome persistence, header subtitle, and Coach/Ayuda destination tests; `renderAt` now exposes the memory router |
| `src/app/router.tsx`, `src/layouts/MemberLayout.tsx`, `src/features/booking/components/DayCarousel.tsx`, `src/features/booking/pages/BookingPage.tsx`, `src/features/my-classes/pages/MisClasesPage.tsx`, `tests/booking-mutations.test.tsx`, `tests/booking-page.test.tsx` | Formatted | Prettier only; no behavior change |

### Verification

| Command | Result |
|---------|--------|
| `npm test -w delta-gim-front-end` | 15 files / 91 tests passed (was 87) |
| `npm run typecheck` | Passed (both workspaces) |
| `npm run lint` | Passed (both workspaces) |
| `npm run format:check` | Passed — all files match Prettier style |

## Remaining Tasks

- [ ] None — slices 1–3 implemented and the verify CRITICAL findings are remediated.

## Status

23/23 tasks complete plus post-verify remediation. Ready for `sdd-verify` on PR 3.
