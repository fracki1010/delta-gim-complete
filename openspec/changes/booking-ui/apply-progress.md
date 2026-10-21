# Apply Progress: Member Booking UI

## Batch

- Change: `booking-ui`
- Slice: **1 — Shell + Read-Only Agenda (PR 1)**
- Mode: Standard (Strict TDD off; tests additive)
- Branch: `feat/booking-ui-1-shell-agenda`
- Base: `main`
- Delivery: force-chained / stacked-to-main; local commits only (no remote, no PR)

## Completed Tasks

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

## Files Changed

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

## Verification

| Command | Result |
|---------|--------|
| `npm test` | 13 files / 67 tests passed |
| `npm run typecheck` | Passed |
| `npm run build` | Passed, bundle-size check passed |

## Deviations from Design

1. **Mis Clases placeholder route added in slice 1.** The bottom navigation must expose Mis Clases, and the frontend-shell spec requires the route inside the member layout. Slice 3 will replace the placeholder with the lazy page and its data wiring.
2. **Disabled action placeholders.** Slice 1 renders `Book` / `Join waitlist` as disabled buttons for future sessions, and hides actions entirely for started sessions, per the read-only scope.
3. **Source line count above estimate.** Slice 1 source is ~860 lines plus ~300 test lines, above the ~450 design estimate. The extra volume comes from six required presentational components and the pure date helpers; scope is still one autonomous read-only slice.

## Workload / PR Boundary

- Mode: chained PR slice (PR 1 of 3)
- Work unit: shell + read-only agenda
- Boundary: `main` placeholder → member chrome + weekly agenda; no booking, waitlist, or Mis Clases mutations
- Review budget impact: larger than planned; keep PR 1 isolated and review components/data modules separately
- Rollback: revert this slice; the `/member` placeholder can be restored without backend impact

## Remaining Tasks

- [ ] Slice 2: bookings/waitlist modules, optimistic mutations, toasts, wiring (2.1–2.7)
- [ ] Slice 3: Mis Clases page, route, cancel/leave (3.1–3.4)

## Status

12/12 slice-1 tasks complete. Ready for `sdd-verify` on PR 1.
