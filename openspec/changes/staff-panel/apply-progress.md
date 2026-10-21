# Apply Progress: Staff Panel

## Context

| Field | Value |
|---|---|
| Change | `staff-panel` |
| Slice | S1 — staff shell + admin activity catalog (frontend only) |
| Artifact store | openspec |
| Mode | Standard (Strict TDD disabled; tests additive) |
| Delivery | force-chained · stacked-to-main · 800-line budget |
| Branch | `feat/staff-panel-1-shell-catalog` (from `main`, local only) |
| Status | 9/9 S1 tasks complete — ready for verify |

## Completed Tasks

- [x] 1.1 `features/staff/nav.ts` — destinations, `allow`, `staffHomeForRoles`, subtitles.
- [x] 1.2 `layouts/StaffLayout.tsx` — app bar, permanent/temporary `Drawer`, role filtering, active item.
- [x] 1.3 Shared staff components: `DataTable`, `FormDialog`, `ConfirmDialog`, `StatusChip`, `ForbiddenState`.
- [x] 1.4 `QueryStateBoundary` — `403` → `ForbiddenState`; empty stays a normal empty result.
- [x] 1.5 `features/activities/*` — inactive list, create/update/deactivate, validation, `queryKeys.activities.list`.
- [x] 1.6 `features/staff/pages/ActivitiesPage.tsx` — table, dialogs, validation, confirmation, feedback.
- [x] 1.7 `app/router.tsx` — lazy `/staff` children, per-child `RequireRole`, index → `staffHomeForRoles`.
- [x] 1.8 Tests — `tests/staff-shell.test.tsx`, `tests/staff-activities.test.tsx`, `tests/lazy-routes.test.tsx`.
- [x] 1.9 Verified `npm test` and `npm run build` (all chunks <500 kB).

## Files Changed

| File | Action | What Was Done |
|---|---|---|
| `src/features/staff/nav.ts` | Created | Role-filtered destinations, subtitle lookup, staff home resolution. |
| `src/layouts/StaffLayout.tsx` | Modified | Persistent chrome with responsive `Drawer` and active destination. |
| `src/features/staff/components/*.tsx` | Created | Table, form dialog, confirm dialog, status chip, forbidden and query-state boundaries. |
| `src/features/staff/pages/ActivitiesPage.tsx` | Created | Admin catalog table, create/edit dialog, deactivate confirmation, toast feedback. |
| `src/features/staff/pages/{Desk,Schedule,MySessions,Team}Page.tsx` | Created | Lazy placeholders for S2b/S3 destinations. |
| `src/features/activities/{api,hooks,types,validation}.ts` | Modified/Created | Catalog CRUD client, query hooks, form types and validation. |
| `src/lib/query-keys.ts` | Modified | `activities.list(includeInactive)`. |
| `src/app/router.tsx` | Modified | Staff route tree, nested gates, `staffHomeForRoles` index redirect. |
| `tests/staff-shell.test.tsx` | Created | Nav filtering, landing redirects, forbidden URL, chrome persistence, mobile drawer. |
| `tests/staff-activities.test.tsx` | Created | List/toggle, create, invalid form, edit, deactivate, `403` state. |
| `tests/lazy-routes.test.tsx` | Modified | Lazy staff catalog route for an admin. |

## Verification

| Command | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm test` | 17 files / 104 tests pass |
| `npm run build` | Pass; bundle check passes, largest chunk `vendor-mui` 312.80 kB raw |

## Deviations from Design

- **Default coach picker deferred.** The directory client (`GET /users`) lands in S2a, so the S1 form omits `defaultCoachId`. Editing omits the field from `PATCH`, which preserves any existing value server-side; backend still validates coach ids. The picker should be added with the S2a directory client.
- **Placeholder pages are separate files.** `DeskPage`, `SchedulePage`, `MySessionsPage`, and `TeamPage` are individual lazy modules so S2b/S3 replace them without touching the shell.
- **`QueryStateBoundary` folder.** Task 1.4 did not name a path; it lives beside the other shared staff components and `DataTable` renders the empty row state so empty results never look like permission failures.

## Workload / PR Boundary

- Mode: chained PR slice (stacked-to-main).
- Current work unit: S1 — staff shell + admin catalog, frontend only.
- Boundary: starts from `main`; ends with staff navigation, shared staff UI primitives, and activity CRUD against existing endpoints. No backend, schedule, coach, reception, or team functionality.
- Review budget: the implementation plus additive tests is larger than the 500-line estimate (activities page and test suites dominate). The slice remains a single deliverable unit and no remote/PR was created.
- Rollback: revert the four commits on the slice branch; `main` is untouched and the previous placeholder staff route returns.

## Commits

| Commit | Message |
|---|---|
| `d413eee` | `feat(staff): add shared table, dialog, and query-state components` |
| `591f2c8` | `feat(activities): add catalog CRUD client and admin catalog page` |
| `111d101` | `feat(staff-shell): wire role-aware routes and cover S1 flows` |

## Remaining Tasks

- [ ] S2a — `GET /users`, roster enrichment, attendance window (backend).
- [ ] S2b — coach and reception consoles.
- [ ] S3 — weekly schedule and invitations/team.
