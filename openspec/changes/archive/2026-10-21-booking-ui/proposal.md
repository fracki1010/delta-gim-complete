# Proposal: Member Booking UI

## Intent

Members land on a placeholder at `/member`; booking has no in-product surface. This frontend-only change delivers the mobile-first "Reservar" flow: browse the week, claim a seat, or join a waitlist.

## Scope

### In Scope
- Member shell: header, bottom nav (Reservar, Mis Clases, Coach, Ayuda).
- Reservar screen: greeting, day carousel, activity pills, class cards, availability badges, 1-tap book, waitlist when full, WhatsApp banner.
- Mis Clases: bookings and waitlist with cancel/leave.
- Loading/empty/error states, member gating, tests.
- Three chained slices.

### Out of Scope
- Backend changes.
- Passes/credits (pill stays hidden).
- Coach name/avatar and waitlist depth → follow-up `booking-agenda-enrichment`.
- Notifications, Coach/Ayuda content (placeholders), payments.

## Capabilities

### New Capabilities
- `member-booking-ui`: agenda browse/filter, availability display, optimistic book/cancel, waitlist actions, Mis Clases list.

### Modified Capabilities
- `frontend-shell`: `/member` index becomes booking; member routes gain header/bottom-nav chrome and Mis Clases.

## Approach

Reuse the MUI v9 theme and `api-client`. Domain modules (`activities`, `sessions`, `bookings`, `waitlist`) plus a `booking` UI feature; `MemberLayout` owns header and nav. One weekly agenda query, filtered client-side. Optimistic book/cancel; waitlist join refetches. Availability from `availableSpots`, `LAST_SPOTS_THRESHOLD = 3`. Coach/waitlist depth show placeholders.

- Slice 1: shell + read-only agenda.
- Slice 2: book/cancel + waitlist mutations.
- Slice 3: Mis Clases.

## Affected Areas

Paths are under `delta-gim-front-end/`.

| Area | Impact | Description |
|------|--------|-------------|
| `src/app/router.tsx`, `src/layouts/MemberLayout.tsx` | Modified | Booking + Mis Clases routes; header and bottom nav |
| `src/features/{activities,sessions,bookings,waitlist}/` | New | api/types/hooks |
| `src/features/{booking,my-classes}/` | New | Pages, components, icon helper |
| `src/lib/query-keys.ts` | Modified | Query keys |
| `tests/` | New/Modified | Slice suites, render helper |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| MUI 9 may lack `BottomNavigation` | Med | Verify in design; fall back to Box/Button |
| Optimistic drift on promotion/409 | Med | Snapshot rollback; invalidate on settle |
| Timezone grouping bugs | Med | Pure `Intl` helpers + unit tests |
| Review budget overrun | High | Three chained slices |

## Rollback Plan

Revert slice commits; slices are additive. Restore the `/member` placeholder and prior `MemberLayout` if slice 1 regresses. No backend or persisted state is touched.

## Dependencies

- Existing endpoints: `/activities`, `/sessions`, `/bookings/me`, `/sessions/:id/bookings`, `/waitlist/me`, `/sessions/:id/waitlist`.
- Authenticated member via `useAuth()`.

## Success Criteria

- [ ] Member books in one tap from `/member`.
- [ ] Full class shows Sold out, offers waitlist join, confirms position.
- [ ] Mis Clases lists and cancels bookings/waitlist.
- [ ] Loading/empty/error states render; non-members blocked.
- [ ] `npm test`, `npm run typecheck`, `npm run build` pass.
