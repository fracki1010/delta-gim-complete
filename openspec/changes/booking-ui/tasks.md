# Tasks: Member Booking UI

Paths under `delta-gim-front-end/`. TDD off; tests additive; frontend only.

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | ~1,000 (~450 / ~300 / ~250) |
| 400-line budget risk | Medium |
| Chained PRs recommended | Yes |
| Suggested split | PR 1 → PR 2 → PR 3 (slices below) |
| Delivery strategy | force-chained |
| Chain strategy | stacked-to-main |

Decision needed before apply: No
Chained PRs recommended: Yes
Chain strategy: stacked-to-main
400-line budget risk: Medium

## Slice 1: Shell + Read-Only Agenda (PR 1)

Boundary: `main` placeholder → member chrome plus read-only weekly agenda.
Verify: `npm test`, `npm run typecheck`, `npm run build`. Rollback: revert PR 1; restore placeholder.

- [x] 1.1 Extend `src/lib/query-keys.ts`: `activities`, `sessions.agendaAll/agenda`, `bookings.mineAll/mine`, `waitlist.mine`.
- [x] 1.2 Create `src/features/activities/{types,api,hooks}.ts` — `GET /activities`, staleTime 300s.
- [x] 1.3 Create `src/features/sessions/{types,api,hooks}.ts` — `useAgenda(from,to)`, date-only keys, 30s stale, `keepPreviousData`.
- [x] 1.4 Create `src/features/booking/lib/availability.ts` — `LAST_SPOTS_THRESHOLD = 3`, `getAvailabilityState`.
- [x] 1.5 Create `src/features/booking/lib/dates.ts` — `toDateKey`, `startOfWeek`, `buildWeekDays`, `resolveAgendaTimeZone`, `groupSessionsByDay` via `Intl`.
- [x] 1.6 Add `src/components/ui/MaterialSymbol.tsx` using `theme.tokens`.
- [x] 1.7 Create booking components: `GreetingCard`, `DayCarousel`, `ActivityFilterPills`, `ClassCard`, `AvailabilityBadge`, `WhatsAppBanner`.
- [x] 1.8 Create `BookingPage.tsx`: ONE weekly query, client-side day/category filter, skeleton/empty/error+retry, no actions after start, no passes pill, neutral coach placeholder.
- [x] 1.9 Rewrite `MemberLayout.tsx`: AppBar (identity, avatar menu, route subtitle) + mounted BottomNavigation (Reservar, Mis Clases, Coach, Ayuda); placeholders for Coach/Ayuda.
- [x] 1.10 Update `router.tsx`: lazy `BookingPage` at `/member` index under member guard.
- [x] 1.11 Add `tests/utils/renderWithProviders.tsx`; test thresholds 0/1/3/4/negative, week keys/DST, filter-without-refetch, states.
- [x] 1.12 Extend `tests/lazy-routes.test.tsx`: member routes render booking; guest blocked.

## Slice 2: Booking + Waitlist Mutations (PR 2)

Boundary: PR 1 read-only → book/cancel plus waitlist join/leave with optimistic rollback.
Verify: mutation/rollback tests, manual flow, test/typecheck/build. Rollback: revert PR 2; read-only remains.

- [x] 2.1 Create `src/features/bookings/{types,api,hooks}.ts` — `POST /sessions/:sessionId/bookings`, `GET /bookings/me`, `DELETE /bookings/:id`.
- [x] 2.2 Create `src/features/waitlist/{types,api,hooks}.ts` — `POST /sessions/:sessionId/waitlist`, `GET /waitlist/me`, `DELETE /waitlist/:id`.
- [x] 2.3 Optimistic book/cancel: cancel `agendaAll`/`mineAll`, snapshot `getQueriesData`, adjust `availableSpots`/`bookedCount`, prepend booking; `onError` restore; `onSettled` invalidate; disable pending.
- [x] 2.4 Join waitlist as invalidate-and-refetch (confirm server `position`); leave invalidates only.
- [x] 2.5 Add `src/components/ui/Toast.tsx`; map `SESSION_FULL`, `ALREADY_BOOKED`, `SESSION_STARTED`, `SESSION_CANCELLED`, `SESSION_AVAILABLE`, `ALREADY_WAITLISTED`.
- [x] 2.6 Wire book/waitlist into `ClassCard`/`BookingPage`; sold-out offers waitlist; started sessions hide actions.
- [x] 2.7 Tests: optimistic apply/rollback/toast, waitlist invalidation, error-code mapping.

## Slice 3: Mis Clases (PR 3)

Boundary: PR 2 → bookings/waitlist lists with cancel/leave and empty state.
Verify: list/empty/cancel tests, test/typecheck/build. Rollback: revert PR 3; nav falls back to placeholder.

- [x] 3.1 Create `src/features/my-classes/pages/MisClasesPage.tsx` from `bookings.mine` + `waitlist.mine`, with loading/empty/error; empty links to Reservar.
- [x] 3.2 Wire cancel and leave with pending disable; update agenda/bookings caches on success.
- [x] 3.3 Add lazy Mis Clases route in `router.tsx` and nav destination in `MemberLayout.tsx`.
- [x] 3.4 Tests: lists, empty state, cancel/leave, member-route guard.
