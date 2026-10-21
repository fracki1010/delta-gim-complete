# Apply Progress: Member Booking UI

## Batches

- Change: `booking-ui`
- Slice 1 — **Shell + Read-Only Agenda (PR 1)** — Mode: Standard (Strict TDD off; tests additive) — Branch: `feat/booking-ui-1-shell-agenda` — Base: `main`
- Slice 2 — **Booking + Waitlist Mutations (PR 2)** — Mode: Standard (Strict TDD off; tests additive) — Branch: `feat/booking-ui-2-mutations` — Base: `feat/booking-ui-1-shell-agenda`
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

## Workload / PR Boundary

- Mode: chained PR slice (PR 2 of 3)
- Work unit: booking + waitlist mutations
- Boundary: PR 1 read-only agenda → 1-tap book, optimistic rollback, waitlist join/leave with toast feedback; no Mis Clases UI
- Review budget impact: larger than planned; review data modules (bookings/waitlist/Toast) separately from the ClassCard/BookingPage wiring
- Rollback: revert this slice; the agenda returns to read-only with no backend impact

## Remaining Tasks

- [ ] Slice 3: Mis Clases page, route, cancel/leave (3.1–3.4)

## Status

19/19 slice-1+2 tasks complete. Ready for `sdd-verify` on PR 2.
