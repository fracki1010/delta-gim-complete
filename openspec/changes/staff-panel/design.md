# Design: Staff Panel

## Technical Approach

Three additive slices on main. The shell is rewritten once (S1) and reused by every console; domain data stays in `features/{activities,sessions,bookings,waitlist}` and gains staff functions over `apiFetch`. The only new backend router is `modules/users`; rosters gain a resolved `member`, so consoles never show ObjectIds. Specs override the proposal (drift flagged for archive): **weekly schedule, invitations/team and `GET /users` are IN scope**.

## Architecture Decisions

| Decision | Choice | Rejected | Rationale |
|---|---|---|---|
| Shell navigation | Permanent `Drawer` (`md+`), temporary below; `STAFF_DESTINATIONS` filtered by `hasAnyRole` | Bottom nav, `Tabs` | 5–7 destinations; mirrors `MemberLayout` chrome |
| Route gating | Union gate on layout + `RequireRole` per child; index → `staffHomeForRoles` | Single layout gate | Forbidden URLs must redirect, not render 403 |
| 403 handling | `QueryStateBoundary` → `ForbiddenState` on `ApiError.status===403` | Trust the guard | Guards are UX; FE/BE role drift is expected |
| Tabular UI | MUI `Table` + `DataTable` wrapper | `@mui/x-data-grid` | Not installed; heavy chunk vs 500 kB budget; small datasets |
| Attendance window | `attendanceOpensAt(startAt, env.ATTENDANCE_WINDOW_MINUTES)` in `bookings/attendance-window.ts`, called only by `markAttendance` | Inline date math | One source of truth; `0` means `startAt` |
| Roster enrichment | Sort as today, then batch `UserModel.find({_id:{$in:ids}, tenantId})` | `$lookup` | Preserves FIFO order and derived positions |
| Member directory | New `modules/users`, one `GET /` (`search`, `roles`, `limit` 20/max 50) | Per-audience routes | One route serves lookup, coach picker, team list |
| Role assignment | **Defer** `PATCH /users/:id` | Patch now | No spec requirement; needs lockout guards. Invites assign roles already. |

## Data Flow

```
StaffPage ─useQuery→ features/*/api ─apiFetch→ GET /sessions/:id/bookings
   │                                    batch user lookup (tenant)
   └── entry: { userId, status, member:{id,name,email}|null }

CheckIn ─useMarkAttendance→ PATCH .../attendance → attendanceOpensAt()
   optimistic flip; rollback on error
```

## File Changes

| File | Action | Description |
|---|---|---|
| `FE src/layouts/StaffLayout.tsx` | Modify | AppBar + responsive Drawer + filtered nav + subtitle |
| `FE src/features/staff/nav.ts` | Create | Destinations, `staffHomeForRoles`, subtitle |
| `FE src/app/router.tsx` | Modify | `/staff` children, per-route gates, index redirect; member tree unchanged |
| `FE src/features/staff/pages/*` | Create | Activities, Schedule, Team, MySessions, Desk |
| `FE src/features/staff/components/*` | Create | `DataTable` (`Table`), `FormDialog` (`Dialog`/`TextField`/`Select`), `ConfirmDialog`, `StatusChip`, `ForbiddenState` |
| `FE src/features/{activities,sessions,bookings}/{api,hooks,types}.ts` | Modify | Catalog CRUD, filters, `generate`, cancel, roster, attendance |
| `FE src/features/{users,team}/` | Create | Directory + invitations clients |
| `FE src/lib/query-keys.ts` | Modify | Keys below |
| `BE src/config/env.ts` | Modify | `ATTENDANCE_WINDOW_MINUTES` (int ≥0, default 30) |
| `BE src/modules/bookings/{attendance-window,schemas,service}.ts` | Create/Modify | Helper, `member`, window check |
| `BE src/modules/waitlist/{schemas,service}.ts` | Modify | `member` enrichment |
| `BE src/modules/users/*`, `src/app.ts` | Create/Modify | Router, controller, service; mount under `API_BASE_PATH` |

## Interfaces / Contracts

```ts
interface MemberSummary { id: string; name: string; email: string }
// BookingView / WaitlistEntryView gain:
member: MemberSummary | null; // null if unresolvable/foreign

// GET /users?search=&roles=member&limit=20 → { users: UserSummary[] }
interface UserSummary { id, name, email, roles: Role[], status: UserStatus }

queryKeys.activities.list(includeInactive)
queryKeys.sessions.list({ from, to, includeCancelled, coachId })
queryKeys.sessions.detail(id)
queryKeys.bookings.roster(id) / queryKeys.waitlist.roster(id)
queryKeys.users.list({ search, roles, limit })
queryKeys.invitations.all()
```

`staleTime`: catalog/schedule 60 s, rosters 15 s, users 60 s. Invalidation: activity → `activities.all()` + `sessions.*`; session/generate/cancel → `sessions.*` + roster; attendance → roster + `sessions.*`; invitation → `invitations.all()`.

## Testing Strategy

| Layer | What | Approach |
|---|---|---|
| FE unit/component | nav filtering, `staffHomeForRoles`, week math; gated nav, redirects, 403 vs empty, dialogs, roster names, optimistic/rollback | Vitest, RTL + `vi.mock` |
| BE unit | window −30/−31/−20/0, env invalid/absent | Vitest + `parseEnv` |
| BE integration | `GET /users` RBAC/isolation/secrets; enrichment; window | Supertest + memory Mongo |
| Build | chunk budget | `npm run build` |

## Migration / Rollout

No data migration. `30` is additive; `0` restores the old rule. Revert S3 → S2 → S1.

## Open Questions

- [ ] Confirm role-change deferral (invite-time assignment only).
- [ ] If S2 exceeds 800 changed lines, split at 2a (`GET /users` + enrichment) / 2b (consoles).

## PR Chain Map

| Slice | Start | Finish | Verification | Rollback |
|---|---|---|---|---|
| **S1** shell + catalog (FE, ≈500) | `StaffLayout`, `nav.ts`, shared components, activities API | Catalog CRUD; filtered nav; 403/empty states | staff-shell, lazy-routes, activities suites + build | Revert; placeholder |
| **S2** `GET /users` + enrichment + coach/reception (≈780) | Env, helper, `modules/users`, enrichment, users client | Coach agenda/roster/attendance; desk rail, lookup, check-in | BE integration, FE suites, build | Revert; rosters lose `member` |
| **S3** schedule + invitations/team (≈600) | Sessions staff API, `features/team`, pages | Week grid, recurrence form, invite/revoke, staff list | `npm test`, build | Revert; S1/S2 unaffected |
