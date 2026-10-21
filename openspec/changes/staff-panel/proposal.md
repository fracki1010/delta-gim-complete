# Proposal: Staff Panel

## Intent

`/staff` is a placeholder, activities need curl, and rosters expose only `userId`, blocking check-in. This delivers a role-aware staff console plus a minimal backend identity delta.

## Scope

**In**: role-aware staff shell (role-filtered drawer, per-route gates); admin activity catalog CRUD; coach roster and attendance; reception roster and check-in; tenant-scoped staff-only `GET /users`; roster `member` enrichment; tests.

**Out**: passes/credits, tenant settings, super_admin console, payments, notifications, weekly schedule, invitations/team, staff booking on behalf.

## Capabilities

**New**: `staff-panel` (shell, catalog CRUD, rosters); `staff-directory` (`GET /users`, enrichment).

**Modified**: `frontend-shell` (staff routes and chrome); `booking-and-waitlist` (configurable pre-start attendance window, default 30 minutes).

## Approach

Additive slices reusing existing endpoints and `features/{activities,sessions,bookings}`. The shell mirrors `MemberLayout` with a role-filtered `Drawer`. MUI `Table` instead of DataGrid plus lazy routes keep chunks under 500 kB. The window reads `ATTENDANCE_WINDOW_MINUTES` (`30` by default, `0` restores today's rule). `GET /users` is scoped by token tenant.

**Slices (stacked-to-main)**: S1 shell + activity CRUD (no backend); S2 `/users`, enrichment, window (backend); S3 coach roster + attendance; S4 reception desk check-in.

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| FE `src/layouts/StaffLayout.tsx` | Modified | Chrome, nav |
| FE `src/app/router.tsx` | Modified | Routes, gates |
| FE `src/features/staff/`, `users/` | New | Pages, shared components |
| FE `src/features/{activities,sessions,bookings}/` | Modified | Staff api, roster, attendance |
| FE `src/lib/query-keys.ts` | Modified | Staff keys |
| BE `src/modules/users/` | New | Router, controller, service |
| BE `src/modules/bookings/*` | Modified | Enrichment, window |
| BE `src/config/env.ts` | Modified | `ATTENDANCE_WINDOW_MINUTES` |
| Both `tests/` trees | Modified | RBAC, enrichment, UI |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Opaque rosters if S2 slips | Med | S2 precedes S3/S4 |
| Window weakens the attendance rule | Med | Staff-only, 409 outside window, env-tunable |
| Guards mistaken for authorization | Med | Pages render `403` as an error state |

## Rollback Plan

Revert the slice PR; all slices are additive. `ATTENDANCE_WINDOW_MINUTES=0` restores the post-start rule without a revert. Revert S3/S4 before S2. Reverting S1 restores the placeholder layout.

## Dependencies

Existing endpoints and RBAC; no new packages.

## Success Criteria

- [ ] Admin creates, edits and deactivates activities through the UI with no backend change.
- [ ] Rosters show member name and email; `GET /users` is staff-only and tenant-scoped.
- [ ] Attendance works from 30 minutes before `startAt`; earlier returns `409`.
- [ ] Each staff role sees only permitted nav items; forbidden URLs redirect.
- [ ] `npm test` and `npm run build` pass; chunks stay under 500 kB.
