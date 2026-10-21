# Design: Member Booking UI

## Technical Approach

Frontend-only, mobile-first booking on the MUI v9 theme and `api-client`. Four data modules mirror backend domains; `booking` composes Reservar, `my-classes` the lists. `MemberLayout` owns AppBar + BottomNav; one weekly agenda query filters client-side.

## Architecture Decisions

| Decision | Choice (rejected) | Rationale |
|---|---|---|
| Modules | Domain data + `booking` UI (monolith) | Reusable; existing pattern |
| Chrome | `MemberLayout` owns chrome (page) | No nav remount |
| Agenda | One query per week (per-day) | No refetch on taps |
| Book/cancel | Optimistic + rollback (invalidate) | Instant; server authoritative |
| Waitlist | Invalidate-and-refetch (optimistic) | Server-derived `position` |
| Dates | Pure `Intl`, session zone (library) | No dependency; DST-safe |

## Module Structure

```
features/{activities,sessions,bookings,waitlist}/{api,types,hooks}.ts
features/booking/
  pages/BookingPage.tsx
  components/{GreetingCard,DayCarousel,ActivityFilterPills,ClassCard,AvailabilityBadge,WhatsAppBanner}.tsx
  lib/{availability,dates}.ts
features/my-classes/pages/MisClasesPage.tsx
components/ui/{MaterialSymbol,Toast}.tsx
```

## Component Tree

```
MemberLayout (AppBar + UserMenu; BottomNav)
└─ Outlet
   ├─ BookingPage
   │  ├─ GreetingCard
   │  ├─ DayCarousel [Chip]
   │  ├─ ActivityFilterPills [Chip]
   │  ├─ ClassCard[] [Card] → AvailabilityBadge [Chip]
   │  └─ WhatsAppBanner [Paper]
   └─ MisClasesPage [Card list + empty state]
```

Tags `[X]` are MUI; unmarked are custom.

## MUI 9 Verification

Verified in `@mui/material@9.5.0` via `require`; all exports exist.

| Need | Import from `@mui/material/<Component>` |
|---|---|
| Nav/chrome | `BottomNavigation`, `BottomNavigationAction`, `AppBar`, `Toolbar`, `IconButton`, `Badge`, `Avatar` |
| Cards/pills | `Card`, `CardContent`, `CardActions`, `Stack`, `Paper`, `Chip` |
| Loading/toast | `Skeleton`, `Snackbar`, `Alert` |

Icons use `MaterialSymbol`; styling is `sx` + `theme.tokens` only.

## Data Layer

Prefix keys span cached weeks:

```ts
sessions: { all, agendaAll: () => [...root,'sessions','agenda'],
            agenda: (from,to) => [...root,'sessions','agenda',from,to] },
bookings: { all, mineAll: () => [...root,'bookings','me'], mine: () => [...root,'bookings','me'] },
activities: { all: () => [...root,'activities'] },
waitlist: { all, mine: () => [...root,'waitlist','me'] },
```

`useAgenda` sends date-only `YYYY-MM-DD`. `staleTime` stays 30s; `useActivities` overrides to 300s. `keepPreviousData` avoids week-switch flashes.

## Mutations

**Book**: `onMutate` cancels `agendaAll`/`mineAll`, snapshots via `getQueriesData`, decrements `availableSpots`/increments `bookedCount`, prepends an optimistic `booked` row. `onError` restores snapshots and toasts the code map (`SESSION_FULL`, `ALREADY_BOOKED`, `SESSION_STARTED`, `SESSION_CANCELLED`). `onSettled` invalidates both. Buttons disable on `isPending`. **Cancel** mirrors it. **Waitlist join**: spinner, invalidate, toast `position`; **leave** invalidates only.

## Availability and Dates

```ts
export type AvailabilityState = 'free' | 'last-spots' | 'sold-out';
export const LAST_SPOTS_THRESHOLD = 3;
export function getAvailabilityState(availableSpots: number): AvailabilityState {
  if (availableSpots <= 0) return 'sold-out';
  if (availableSpots <= LAST_SPOTS_THRESHOLD) return 'last-spots';
  return 'free';
}
```

Copy: "N spots free", "Last N spots", "Sold out". Cards show name, time, location/zone; coach and waitlist depth are placeholders. Category pills join `activity.category`; counts use loaded week.

`dates.ts`: `toDateKey(iso, timeZone)` uses `Intl.DateTimeFormat('en-CA', {timeZone, year, month, day})`; `startOfWeek` returns Monday's key via UTC-noon arithmetic (DST-safe); `buildWeekDays` returns 7 keys; `resolveAgendaTimeZone` takes the modal session zone (browser if empty); `groupSessionsByDay` groups by session zone, sorted by `startAt`.

## States and Gating

Pending → `Skeleton` cards with chrome mounted. Empty → "No classes scheduled" + guidance. Error → `Alert` + Retry calling `refetch`. `startAt <= now` hides actions. Gating: `RequireRole allow={['member']}`; identity from `useAuth()`.

## Data Flow

```
sessions + activities + bookings/me → cache → BookingPage (day/category) → ClassCard → mutation
                                              optimistic write ── onError rollback / onSettled invalidate
```

## File Changes

| File | Action | Slice |
|---|---|---|
| `src/lib/query-keys.ts` | Modify | 1 |
| `src/features/{activities,sessions}/{api,types,hooks}.ts` | Create | 1 |
| `src/features/booking/**`, `src/components/ui/MaterialSymbol.tsx` | Create | 1 |
| `src/layouts/MemberLayout.tsx`, `src/app/router.tsx` | Modify | 1 |
| `src/features/{bookings,waitlist}/**`, `src/components/ui/Toast.tsx` | Create | 2 |
| `src/features/my-classes/pages/MisClasesPage.tsx` | Create | 3 |
| `tests/utils/renderWithProviders.tsx` + suites, `tests/lazy-routes.test.tsx` | Create/Modify | 1–3 |

## Testing Strategy

| Layer | What | Approach |
|---|---|---|
| Unit | badge 0/1/3/4/negative; week keys, midnight, DST | pure fns, fixed instants |
| Component | carousel, pills, badge, ClassCard | Testing Library + user-event |
| Page/hooks | states; optimistic apply/rollback/toast; waitlist invalidation | stubbed `fetch`, `renderHook`, `vi.mock` |
| Router | member routes; guests blocked | extend `lazy-routes` |

`renderWithProviders` is extracted from the duplicated `renderAt`. TDD off; tests additive.

## PR Chain Map

| Slice | Start → Finish | Verification | Rollback |
|---|---|---|---|
| 1 Shell + agenda (~450) | query keys + activities/sessions + layout/router + components | week/filters/states; test/typecheck/build | Revert; restore placeholder |
| 2 Booking + waitlist (~300) | bookings/waitlist + optimistic hooks + toasts | mutation/rollback tests; manual flow | Revert; stays read-only |
| 3 Mis Clases (~250) | page + route + cancel/leave | list/empty tests | Revert; nav → placeholder |

Each slice fits the 800-line budget.

## Migration / Rollout

No migration. Additive code; revert restores the placeholder.

## Open Questions

- [ ] Gym timezone is not exposed; grouping uses the modal session zone. Revisit in `booking-agenda-enrichment`.
- [ ] Confirm the "Booked" chip sourced from `bookings/me`.
