# Verification Report

**Change**: booking-ui
**Version**: N/A (delta specs: member-booking-ui + frontend-shell)
**Mode**: Standard (Strict TDD off; tests additive)
**Date**: 2026-10-21
**Branch**: `feat/booking-ui-3-mis-clases` (stacked, local commits only)
**Latest verdict**: **PASS WITH WARNINGS** — see [Re-Verification (Pass 2)](#re-verification-pass-2--2026-10-21). The Pass 1 sections below are kept as historical evidence.

## Completeness

| Metric | Value |
|--------|-------|
| Tasks total | 23 |
| Tasks complete | 23 |
| Tasks incomplete | 0 |

All tasks in `tasks.md` (1.1–1.12, 2.1–2.7, 3.1–3.4) are checked and match the implementation files. Backend source was not modified: `git diff --name-only main...HEAD` returns no `delta-gim-backend/` paths.

## Build & Tests Execution

**Typecheck**: ✅ Passed (both workspaces, exit 0)
```text
npm run typecheck
  delta-gim-backend   tsc -p tsconfig.json --noEmit
  delta-gim-front-end tsc -p tsconfig.json --noEmit && tsc -p tsconfig.node.json --noEmit
```

**Lint**: ✅ Passed (both workspaces, exit 0)
```text
npm run lint
  delta-gim-backend   eslint . --no-error-on-unmatched-pattern
  delta-gim-front-end eslint . --no-error-on-unmatched-pattern
```

**Tests**: ✅ 265 passed / 0 failed / 0 skipped (exit 0)
```text
npm test -w delta-gim-backend   → Test Files 18 passed / Tests 178 passed
npm test -w delta-gim-front-end → Test Files 15 passed / Tests  87 passed
npm test (root)                 → both workspaces green
```
Backend count is 178 — unchanged, consistent with the "no backend changes" constraint.
The frontend suite emits a non-fatal stderr warning in `booking-page.test.tsx`
("Query data cannot be undefined … bookings/me") because that suite's fetch stub
answers `/bookings/me` with `{}`; see SUGGESTION 3.

**Build**: ✅ Passed (exit 0)
```text
npm run build
  vite v8.3.4 — 743 modules transformed, built in 189ms
  check:bundle-size → "Bundle size check passed: every chunk is at or under 500 kB."
  Largest chunks: vendor-react 311.56 kB (304.27 kB raw), vendor-mui 238.13 kB, BookingPage 5.97 kB, MisClasesPage 4.87 kB
```

**Format check**: ❌ Failed (exit 1)
```text
npm run format:check
[warn] delta-gim-front-end/src/app/router.tsx
[warn] delta-gim-front-end/src/features/booking/components/DayCarousel.tsx
[warn] delta-gim-front-end/src/features/booking/pages/BookingPage.tsx
[warn] delta-gim-front-end/src/features/my-classes/pages/MisClasesPage.tsx
[warn] delta-gim-front-end/src/layouts/MemberLayout.tsx
[warn] delta-gim-front-end/tests/booking-mutations.test.tsx
[warn] delta-gim-front-end/tests/booking-page.test.tsx
```

**Coverage**: ➖ Not available (`openspec/config.yaml` sets `coverage_threshold: 0`, no coverage script).

## Spec Compliance Matrix

Legend: ✅ COMPLIANT (covering test passed) · ⚠️ PARTIAL (test passed but does not cover the whole scenario) · ❌ UNTESTED / FAILING.

### Delta: member-booking-ui

| Requirement | Scenario | Test (file > test) | Result |
|-------------|----------|--------------------|--------|
| Weekly Agenda and Client-Side Filters | Local filtering | `booking-page.test.tsx` > "filters by day and category without another agenda request" (asserts `/sessions` called exactly once after day + category taps) | ✅ COMPLIANT |
| Weekly Agenda and Client-Side Filters | Week change refetches once | `booking-mutations.test.tsx` > "offers the waitlist for a sold-out session…" and "rolls back an optimistic booking…" click "Next week" and render next-week data, but no test counts agenda requests after the week change | ⚠️ PARTIAL |
| Class Cards and Availability | Availability thresholds | `availability.test.ts` > "maps 0/1/3/4/12 spots…", "exposes the last-spots threshold as three", "describes each bucket" (`free | last-spots | sold-out`, threshold 3) | ✅ COMPLIANT |
| Class Cards and Availability | Started session | `booking-mutations.test.tsx` > "hides actions for a session that already started" | ✅ COMPLIANT |
| Booking and Cancellation | One-tap booking | `booking-mutations.test.tsx` > "applies a booking optimistically and rolls it back on failure" (agenda `availableSpots` −1 and booking prepended to the `bookings.me` cache read by Mis Clases); page-level "rolls back an optimistic booking…" | ✅ COMPLIANT |
| Booking and Cancellation | Cancel releases spot | `booking-mutations.test.tsx` > "releases a seat optimistically on cancel and restores it on failure"; `mis-clases.test.tsx` > "cancels a booking and updates the list plus agenda cache" (DELETE `/bookings/booking-1`) | ✅ COMPLIANT |
| Booking and Cancellation | Failure rolls back | `booking-mutations.test.tsx` > "applies a booking optimistically and rolls it back…" (snapshot restore for agenda + bookings) and page-level toast/`SESSION_FULL` mapping | ✅ COMPLIANT |
| Waitlist Join and Leave | Join confirms position | `booking-mutations.test.tsx` > "refetches the waitlist after joining and reports the server position" (waitlist re-read after join, server `position` surfaced); page-level `"You're #3 on the waitlist."` | ✅ COMPLIANT |
| Waitlist Join and Leave | Free seat | `booking-mutations.test.tsx` > "maps SESSION_AVAILABLE to member-facing copy" only; no test attempts a join against a free-spot session and asserts the prompt plus absence of an entry | ⚠️ PARTIAL |
| Mis Clases Lists | Lists | `mis-clases.test.tsx` > "lists bookings and waitlist entries with their actions" | ✅ COMPLIANT |
| Mis Clases Lists | No bookings | `mis-clases.test.tsx` > "renders an empty state that links back to the agenda" | ✅ COMPLIANT |
| Screen States and Member Gating | State rendering | `booking-page.test.tsx` > skeleton, empty, and retryable-error tests | ✅ COMPLIANT |
| Screen States and Member Gating | Non-member blocked | `RequireRole.test.tsx` > "redirects to the fallback route when the role is not allowed" and `auth-guards.test.tsx` > same; guard is wired on `/member`. No route-level test renders `/member` or `/member/mis-clases` as an authenticated non-member | ⚠️ PARTIAL |

### Delta: frontend-shell

| Requirement | Scenario | Test (file > test) | Result |
|-------------|----------|--------------------|--------|
| Role-Gated Routing Skeleton | Routes render within their layout | `lazy-routes.test.tsx` > "loads the guarded member tree with the booking agenda for a member" (heading + `navigation` inside the member shell) | ✅ COMPLIANT |
| Role-Gated Routing Skeleton | Restricted route blocks an unauthorized role | `RequireRole.test.tsx` > "redirects to the fallback route when the role is not allowed"; `auth-guards.test.tsx` > "redirects an authenticated user with the wrong role home" | ✅ COMPLIANT |
| Role-Gated Routing Skeleton | Bootstrap loading defers the guard decision | `lazy-routes.test.tsx` > "does not redirect while the session is still bootstrapping"; `auth-guards.test.tsx` > "renders a loading state and does not redirect while bootstrapping" | ✅ COMPLIANT |
| Role-Gated Routing Skeleton | Member routes resolve to booking surfaces | `lazy-routes.test.tsx` > "loads the guarded member tree with the booking agenda" and "loads the lazy Mis Clases route for a member" | ✅ COMPLIANT |
| Role-Gated Routing Skeleton | Guest cannot reach booking | `lazy-routes.test.tsx` > "does not render booking content for a guest" and "does not render Mis Clases for a guest" | ✅ COMPLIANT |
| Member App Shell Chrome | Chrome persists across member routes | (none found) — no test navigates Reservar → Mis Clases and asserts the same header/nav stay mounted with Mis Clases active | ❌ UNTESTED |
| Member App Shell Chrome | Header reflects the active route | (none found) — no test asserts the AppBar subtitle equals the active destination label | ❌ UNTESTED |
| Member App Shell Chrome | Coach and Ayuda destinations exist | (none found) — no test visits `/member/coach` or `/member/ayuda` | ❌ UNTESTED |

**Compliance summary**: 15/21 scenarios fully compliant, 3 partial, 3 untested (all three untested scenarios are Member App Shell Chrome, slice 1 scope).

## Correctness (Static Evidence)

| Requirement | Status | Notes |
|------------|--------|-------|
| One weekly agenda query, client-side filters | ✅ Implemented | `BookingPage` calls `useAgenda(weekStart, weekEnd)` once per week; `selectedDay`/`category` only filter memoized data (`BookingPage.tsx:52,97-101`). `useAgenda` uses date-only keys, 30s stale, `keepPreviousData` (`sessions/hooks.ts`). |
| Availability thresholds | ✅ Implemented | `LAST_SPOTS_THRESHOLD = 3`; `<=0 sold-out`, `<=3 last-spots`, else `free` (`booking/lib/availability.ts`). Badge renders the same function. |
| No actions after start | ✅ Implemented | `ClassCard` computes `started = Date.parse(startAt) <= Date.now()` and omits `CardActions` (`ClassCard.tsx:65,117`). |
| Optimistic book/cancel + snapshot rollback | ✅ Implemented | `onMutate` cancels `agendaAll`/`mineAll`, snapshots with `getQueriesData`, mutates both caches, `onError` restores, `onSettled` invalidates; buttons disable via `isPending` (`bookings/hooks.ts`). |
| Waitlist join/leave semantics | ✅ Implemented | Join invalidates waitlist + agenda on success and surfaces server `position`; leave invalidates waitlist only (`waitlist/hooks.ts`). Endpoint/response shapes match backend (`{ waitlistEntry, position }`, DELETE 204). |
| Passes pill hidden | ✅ Implemented | No passes/credits UI in the member feature (`grep` finds none); `GreetingCard` shows only greeting + month. |
| Neutral coach/waitlist placeholders | ✅ Implemented | "Coach to be announced" on cards; no waitlist depth is rendered anywhere. |
| Member-only gating | ✅ Implemented | `/member` tree wrapped in `RequireAuth > RequireRole allow={['member']}`; `hasAnyRole` admits `super_admin`; BookingPage and MisClasesPage are lazy children. |
| No tokens read in JS | ✅ Implemented | Auth bootstraps from `GET /auth/me` (`auth/api.ts`); no `localStorage`/`sessionStorage` auth storage. The only cookie read is the non-httpOnly CSRF token in `api-client.ts`, not an auth credential. |
| No backend changes | ✅ Verified | No `delta-gim-backend/` path in `main...HEAD`; backend suite unchanged at 178 tests. |
| Chunks ≤ 500 kB | ✅ Verified | `check:bundle-size` passed after a real build; largest raw chunk 304.27 kB. |
| Mis Clases lists + actions | ✅ Implemented | `MisClasesPage` reads `bookings.me` + `waitlist.me`, joins session/activity from a 91-day agenda window, cancel via DELETE booking, leave via DELETE waitlist, skeleton/empty/error states. |

## Coherence (Design)

| Decision | Followed? | Notes |
|----------|-----------|-------|
| Domain data modules + `booking` UI module | ✅ Yes | `features/{activities,sessions,bookings,waitlist}` + `features/booking`, `features/my-classes`. |
| `MemberLayout` owns AppBar + BottomNav | ✅ Yes | Single layout element wraps `Outlet`; nav destinations Reservar/Mis Clases/Coach/Ayuda; subtitle from active route. |
| One agenda query per week | ✅ Yes | `useAgenda(weekStart, weekEnd)`, client-side day/category filtering. |
| Optimistic book/cancel with rollback | ✅ Yes | Snapshot/restore helpers over `agendaAll` + `mineAll`; invalidate on settle. |
| Waitlist invalidate-and-refetch | ✅ Yes | Join invalidates and reads server `position`; leave invalidates only. |
| Pure `Intl` dates, DST-safe | ✅ Yes | `dates.ts` uses `Intl.DateTimeFormat` and UTC-noon arithmetic; DST tests pass. |
| MUI 9 + `MaterialSymbol`, tokens only | ✅ Yes | Build/lint pass; components import from `@mui/material/<Component>`; no new design system. |
| Query key prefixes | ✅ Yes | `sessions.agendaAll/agenda`, `bookings.mineAll/mine`, `activities.all`, `waitlist.mine`. |
| Design deviations documented in apply-progress | ✅ Disclosed | (1) "Booking…" pending label, (2) cancel hook without UI in slice 2, (3) Mis Clases 91-day session-detail window, (4) active-status-only lists. No deviation breaks a tested scenario; the window fallback weakens the "timing/activity" guarantee beyond 91 days (see SUGGESTION 2). |
| Testing strategy incl. component chrome | ⚠️ Partially | Availability/dates/page/hooks/router layers exist, but no `MemberLayout` chrome tests, which is the root cause of the three UNTESTED scenarios. |

## Review Slice Overages

Measured with `git diff --numstat` over the implemented commit ranges (previous slice tip → slice tip):

| Slice | Range | Files | Insertions | Deletions | Source lines | Test lines | Total changed |
|-------|-------|-------|-----------|-----------|--------------|-----------|---------------|
| S1 Shell + agenda | `c8a05e8..f245e75` | 24 | 1334 | 17 | 1008 | 343 | 1351 |
| S2 Booking + waitlist | `f245e75..d4f9a6c` | 17 | 1547 | 10 | 444 | 340 | 1557 (784 code/tests + 773 docs) |
| S3 Mis Clases | `d4f9a6c..f9d6973` | 6 | 655 | 32 | 328 | 282 | 687 (610 code/tests + 77 docs) |

Every slice exceeds the 400-line review budget. The orchestrator-provided estimates (~860 / ~861 / ~605) understate the measured totals for S1 and S2; S3's 605 matches the final feature commit's insertion count. `tasks.md` forecast ~1,000 changed lines total; actual code+test volume is ~2,745 lines (~3,537 including artifacts).

## Issues Found

### CRITICAL

1. **UNTESTED — `frontend-shell` / "Chrome persists across member routes".** No test navigates between member routes and asserts the AppBar + BottomNavigation stay mounted with the active destination updated. Static evidence is strong (`MemberLayout` owns the chrome and wraps `Outlet`), but the spec scenario has no runtime covering test.
2. **UNTESTED — `frontend-shell` / "Header reflects the active route".** No test asserts the AppBar subtitle matches the active destination (`Reservar` / `Mis Clases` / `Coach` / `Ayuda`).
3. **UNTESTED — `frontend-shell` / "Coach and Ayuda destinations exist".** No test visits `/member/coach` or `/member/ayuda`; only the nav is asserted to exist on `/member`.

Remediation: three small additions to `tests/lazy-routes.test.tsx` (navigate `/member` → `/member/mis-clases`, asserting nav persistence + subtitle; visit `/member/coach` and `/member/ayuda`).

### WARNING

1. **PARTIAL — "Week change refetches once".** Week navigation is exercised in `booking-mutations.test.tsx`, but no test asserts exactly one agenda request after the week change (the filter test does assert a single request).
2. **PARTIAL — "Free seat" (`SESSION_AVAILABLE`).** The copy map is tested; the behavioral flow (join attempt on a session with free spots → prompt to book, no entry appears) is not.
3. **PARTIAL — "Non-member blocked".** Guard-level tests and router wiring exist, but no route-level test renders `/member` or `/member/mis-clases` with an authenticated non-member role.
4. **`npm run format:check` fails** in 7 files (`router.tsx`, `DayCarousel.tsx`, `BookingPage.tsx`, `MisClasesPage.tsx`, `MemberLayout.tsx`, `booking-mutations.test.tsx`, `booking-page.test.tsx`). Trivially fixable with `npm run format`; not covered by the tasks' verify list but is a repo gate.
5. **All three review slices exceed the 400-line budget** (S1 ~1351, S2 ~1557 total / 784 code+tests, S3 ~687 total / 610 code+tests). Chained PRs were correctly used, but each slice still demands a large review; `tasks.md` underestimated the volume.

### SUGGESTION

1. **Neutral placeholders are intentional and spec-aligned.** "Coach to be announced" and the absence of waitlist depth satisfy the "must not be fabricated" rule; revisit in `booking-agenda-enrichment` when coach data is exposed.
2. **Out-of-window rows show "Class details unavailable".** `MisClasesPage` resolves session details from a 91-day agenda window (bounded by the backend's 92-day cap); bookings further out lose time/location/activity. Acceptable fallback for now, but it weakens the "timing, activity" guarantee at the edge — consider a batched session lookup or an enrichment endpoint later.
3. **Test noise + envelope robustness.** `booking-page.test.tsx` stubs `/bookings/me` with `{}`, producing `Query data cannot be undefined` stderr. Stub `{ bookings: [] }` and consider `?? []` in the list API parsers so a malformed envelope degrades to an empty list.
4. **Grouping uses the modal session timezone**, not each session's own zone (`resolveAgendaTimeZone`). With uniform gym zones this is correct; a mixed-zone week could bucket a session on the wrong local day. This is already an open question in `design.md`.
5. **"Booking…" pending label over "Booked"** is a documented, user-visible deviation; it improves feedback and does not break the one-tap scenario.

## Verdict

**FAIL**

All 23 tasks are complete, all suites/typecheck/lint/build pass, no backend changes, and the UI behavior matches the specs. The change fails verification only because three required `frontend-shell` Member App Shell Chrome scenarios have no runtime covering test (CRITICAL UNTESTED), plus one repo format gate failure and partial coverage on three scenarios. Add the three chrome/route tests and run `npm run format`, then re-verify; the verdict should move to PASS WITH WARNINGS.

---

# Re-Verification (Pass 2) — 2026-10-21

**Trigger**: Pass 1 verdict was FAIL on 3 CRITICAL untested `frontend-shell` / Member App Shell Chrome scenarios plus a failing `format:check` gate.
**Fix under review**: `8ac2ed6` (chrome/destination tests), `b1bdf5e` (Prettier formatting), `0525666` (apply-progress record).
**Mode**: Standard (Strict TDD off — no TDD checks run).
**Scope**: focused re-run of every gate; no production code was modified by the verifier.

## Remediation Diff Review

| Commit | Contents | Changed lines | Assessment |
|--------|----------|---------------|------------|
| `8ac2ed6` | `delta-gim-front-end/tests/lazy-routes.test.tsx` only (+83/−10) | 93 | Adds 4 tests and exposes the memory router from `renderAt`; no production code touched. Under the 400-line review budget. |
| `b1bdf5e` | 7 previously-flagged files (+43/−27) | 70 | Prettier only (line wrapping/JSX formatting); no behavior change. Under budget. |
| `0525666` | `openspec/changes/booking-ui/apply-progress.md` (+31/−2) | 33 | Documentation record of the remediation. |

`git diff --name-only main...HEAD` still contains **0** `delta-gim-backend/` paths. `/member/coach` and `/member/ayuda` already existed as `PlaceholderPage` routes in `router.tsx`, so no route code was added for the fix.

## Commands Re-Executed (this pass)

| Command | Result |
|---------|--------|
| `npm run typecheck` | ✅ exit 0 (both workspaces) |
| `npm run lint` | ✅ exit 0 (both workspaces) |
| `npm test -w delta-gim-front-end` | ✅ 15 files / **91 tests passed** (was 87, +4) |
| `npm test -w delta-gim-backend` | ✅ 18 files / **178 tests passed** (unchanged) |
| `npm test` (root) | ✅ 18/178 + 15/91, exit 0 |
| `npm run build` | ✅ exit 0, 743 modules, `check:bundle-size` passed (largest raw chunk 304.27 kB) |
| `npm run format:check` | ✅ **exit 0 — "All matched files use Prettier code style!"** (was ❌ 7 files) |

Target counts were met exactly: frontend ~91, backend ~178.

## New Tests: Non-Vacuity Check

The three new chrome tests were read in full and executed individually (`npx vitest run tests/lazy-routes.test.tsx --reporter=verbose` → 12/12 passed). They exercise the real route tree, not a stub:

- `renderAt()` mounts the exported `routes` in a `createMemoryRouter` inside `AuthProvider`/`QueryClientProvider`, with an authenticated member.
- Navigation uses `userEvent.click` on the real bottom-navigation button and then asserts `router.state.location.pathname === '/member/mis-clases'` — a vacuous render would not change the route.
- Persistence is asserted by **DOM node identity** (`expect(getMemberHeader()).toBe(header)`, `expect(screen.getByRole('navigation')).toBe(navigation)`), which fails if the layout remounts. `getMemberHeader()` throws if no member AppBar with the "Account menu" button is found, so a missing shell cannot pass silently.
- Active-state assertions use the real MUI classes (`toHaveClass('Mui-selected')`) for both the newly active and previously active destinations.
- Header subtitle assertions are scoped with `within(header)`, so bottom-nav labels cannot accidentally satisfy them; the test also asserts the old label is gone (`queryByText('Reservar')).toBeNull()`).
- The Coach/Ayuda `it.each` cases assert route pathname, heading, placeholder copy, header presence, nav presence, selected destination, and subtitle for each path.

No `skip`/`todo` markers were introduced; the suite reports 0 skipped.

## Spec Compliance Matrix (updated rows only)

### Delta: frontend-shell — Member App Shell Chrome

| Requirement | Scenario | Test (file > test) | Result |
|-------------|----------|--------------------|--------|
| Member App Shell Chrome | Chrome persists across member routes | `lazy-routes.test.tsx` > "keeps the member shell chrome mounted when navigating to Mis Clases" (navigates via bottom nav; asserts same AppBar/nav DOM nodes, `Mui-selected` on Mis Clases, pathname `/member/mis-clases`) | ✅ COMPLIANT |
| Member App Shell Chrome | Header reflects the active route | `lazy-routes.test.tsx` > "reflects the active member route in the header subtitle" (`Reservar` → `Mis Clases` inside the AppBar, previous subtitle removed); Coach/Ayuda subtitles also asserted by the destination test | ✅ COMPLIANT |
| Member App Shell Chrome | Coach and Ayuda destinations exist | `lazy-routes.test.tsx` > "renders the /member/coach destination inside the member layout" and "…/member/ayuda…" (heading, placeholder copy, header, nav, pathname, selected destination) | ✅ COMPLIANT |

**Compliance summary (Pass 2)**: **18/21 scenarios compliant, 3 PARTIAL, 0 UNTESTED** (was 15 compliant / 3 partial / 3 untested).

All rows outside this table are unchanged from Pass 1 and remain as recorded above. The three PARTIAL rows are the same non-blocking ones: "Week change refetches once", "Free seat (`SESSION_AVAILABLE`)", and "Non-member blocked".

## Issues Found (Pass 2)

### CRITICAL

None. All 3 Pass 1 CRITICALs are resolved by passing, non-vacuous covering tests.

### WARNING

1. **PARTIAL — "Week change refetches once"** (`member-booking-ui`). Week navigation is exercised in `booking-mutations.test.tsx`, but no test asserts exactly one agenda request after the week change. Unchanged from Pass 1.
2. **PARTIAL — "Free seat" (`SESSION_AVAILABLE`)**. The copy map is tested; the behavioral flow (join attempt on a free-spot session → prompt to book, no entry appears) is not. Unchanged.
3. **PARTIAL — "Non-member blocked"**. Guard-level tests exist, but no route-level test renders `/member` or `/member/mis-clases` with an authenticated non-member. Unchanged.
4. **All three review slices exceed the 400-line budget** (S1 ~1351, S2 ~1557 total / 784 code+tests, S3 ~687 total / 610 code+tests). Each slice still demands a large review even though chained PRs were used. Unchanged. (The remediation commits themselves, 93 and 70 changed lines, are within budget.)

Resolved since Pass 1: `npm run format:check` now passes (the former WARNING 4).

### SUGGESTION

Unchanged from Pass 1, all still valid and non-blocking:

1. Neutral placeholders ("Coach to be announced", no waitlist depth) are intentional and spec-aligned; revisit in `booking-agenda-enrichment`.
2. `MisClasesPage` resolves details from a 91-day agenda window (backend cap 92 days); out-of-window rows show "Class details unavailable". Acceptable fallback; consider a batched lookup or enrichment endpoint.
3. `booking-page.test.tsx` still answers `/bookings/me` with `{}`, which emits a non-fatal `Query data cannot be undefined` stderr warning. Stub `{ bookings: [] }` and consider `?? []` in the list parsers.
4. Grouping uses the modal session timezone (`resolveAgendaTimeZone`), not each session's own zone; correct for uniform gym zones, an open question in `design.md`.
5. "Booking…" pending label over "Booked" is a documented, user-visible deviation; it improves feedback and breaks no scenario.

## Verdict (Pass 2 — supersedes Pass 1)

**PASS WITH WARNINGS**

Every gate is now green (`typecheck`, `lint`, `test` 91+178, `build` with bundle-size check, `format:check`), all 23 tasks remain complete, the backend is untouched, and the 3 previously CRITICAL Member App Shell Chrome scenarios now have passing covering tests that genuinely render the shell, navigate through the real router, and assert node identity plus active state. The remaining issues are the 3 known PARTIAL scenarios, the review-slice overages, and non-blocking suggestions — none block archive.
