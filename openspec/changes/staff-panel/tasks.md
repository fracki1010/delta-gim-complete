# Tasks: Staff Panel

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | S1 500 · S2a 420 · S2b 360 · S3 600 (~1,880) |
| Suggested split | PR1 S1 → PR2 S2a → PR3 S2b → PR4 S3 |
| Delivery | force-chained · stacked-to-main · 800 budget |

```text
Decision needed before apply: No
Chained PRs recommended: Yes
Chain strategy: stacked-to-main
400-line budget risk: High
```

Order `main ← S1 ← S2a ← S2b ← S3`. S2a/S2b are pre-authorized; use 2b if S2a + consoles exceed 800.

### Suggested Work Units

| Unit | Start → finish | Verification | Rollback |
|------|----------------|--------------|----------|
| S1 · PR1 | nav, layout, components → `ActivitiesPage`, routes | staff-shell, activities, build | placeholder returns |
| S2a · PR2 | env, `attendance-window`, `modules/users` → enrichment | env/window, users, roster integration | rosters lose `member` |
| S2b · PR3 | bookings/users clients → `MySessionsPage`, `DeskPage` | coach/reception suites, build | consoles removed |
| S3 · PR4 | sessions/team clients → `SchedulePage`, `TeamPage` | admin suites, build | S1/S2 unaffected |

Guardrails: MUI `Table`/`Dialog`; `attendanceOpensAt()` owns the window; batched enrichment (no `$lookup`); no `PATCH /users`.

## Slice S1 — Staff shell + admin catalog (FE only)

- [x] 1.1 Create `features/staff/nav.ts`: destinations + `allow`, `staffHomeForRoles`, subtitles.
- [x] 1.2 Rewrite `layouts/StaffLayout.tsx`: AppBar, permanent/temporary `Drawer` filtered by `hasAnyRole`, active item.
- [x] 1.3 Create `features/staff/components/{DataTable,FormDialog,ConfirmDialog,StatusChip,ForbiddenState}.tsx` (MUI `Table`/`Dialog`).
- [x] 1.4 Add `QueryStateBoundary`: 403 → `ForbiddenState`, empty ≠ error.
- [x] 1.5 Extend `features/activities/*` with inactive list + CRUD; add `queryKeys.activities.list`.
- [x] 1.6 Create `features/staff/pages/ActivitiesPage.tsx`: table, dialogs, validation.
- [x] 1.7 Update `app/router.tsx`: lazy `/staff` children (consoles as placeholders), per-child `RequireRole`, index → `staffHomeForRoles`.
- [x] 1.8 Tests: `tests/staff-shell.test.tsx`, `tests/staff-activities.test.tsx`, `tests/lazy-routes.test.tsx`.
- [x] 1.9 Verify `npm test`, `npm run build` (chunks <500 kB).

## Slice S2a — Directory + enrichment + window (BE)

- [x] 2.1 Add `ATTENDANCE_WINDOW_MINUTES` to `config/env.ts` (int ≥0, default 30; error names the key).
- [x] 2.2 Create `modules/bookings/attendance-window.ts`: `attendanceOpensAt(startAt, minutes)`, `0` → `startAt`.
- [x] 2.3 Use it in `bookings.service.ts`; keep `409 SESSION_NOT_STARTED` and the role gate.
- [x] 2.4 Create `modules/users/{routes,controller,service,schemas}.ts`: staff-only `GET /users`, token tenant, `search`/`roles`/`limit` 20–50, identity fields only.
- [x] 2.5 Mount once in `app.ts` under `API_BASE_PATH`; `/users` stays 404.
- [x] 2.6 Enrich booking/waitlist views via batch `UserModel.find({_id:{$in}, tenantId})` after sorting; null when unresolved.
- [x] 2.7 Tests: `env.test.ts`, `attendance-window.test.ts` (−30/−31/−20/0), `users.test.ts` (RBAC/isolation/secrets), roster/waitlist order.
- [x] 2.8 Verify `npm test`.

## Slice S2b — Coach and reception consoles (FE)

- [ ] 3.1 Extend `bookings/*`: roster + `useMarkAttendance` (optimistic/rollback); `waitlist/*` roster; `sessions/*` `coachId`.
- [ ] 3.2 Create `features/users/*`; add `queryKeys.users.list`, `bookings.roster`, `waitlist.roster`.
- [ ] 3.3 Create `features/staff/pages/MySessionsPage.tsx`: own agenda, cancelled opt-in, roster + attendance.
- [ ] 3.4 Create `features/staff/pages/DeskPage.tsx`: today rail, inline roster, lookup, check-in, read-only waitlist.
- [ ] 3.5 Replace desk/my-sessions placeholders; gate with `RequireRole`; `ForbiddenState` on 403; surface 409 without mutation.
- [ ] 3.6 Tests: `tests/coach-console.test.tsx`, `tests/reception-console.test.tsx`.
- [ ] 3.7 Verify `npm test`, `npm run build`.

## Slice S3 — Weekly schedule + invitations/team (FE)

- [ ] 4.1 Extend `sessions/*`: list filters, create/update/cancel, `generate`; `queryKeys.sessions.detail`.
- [ ] 4.2 Create `features/team/*` invitations; `queryKeys.invitations.all`.
- [ ] 4.3 Create `features/staff/pages/SchedulePage.tsx`: week nav, cancelled toggle, table, dialogs, capacity error.
- [ ] 4.4 Add recurrence dialog; report created/skipped; rerun reports all skipped.
- [ ] 4.5 Create `features/staff/pages/TeamPage.tsx`: invitations, invite (no `super_admin`), revoke, staff list.
- [ ] 4.6 Replace schedule/team placeholders in `router.tsx`; keep `RequireRole` + `ForbiddenState` on every page.
- [ ] 4.7 Tests: `tests/admin-schedule.test.tsx`, `tests/admin-team.test.tsx`.
- [ ] 4.8 Verify `npm test`, `npm run build`; no `@mui/x-data-grid`, no `PATCH /users`.
