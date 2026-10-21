# Verification Report

**Change**: class-booking
**Version**: N/A (delta specs, no version field)
**Mode**: Standard (Strict TDD `false` per `openspec/config.yaml`; tests additive)
**Verified at**: 2026-10-21
**Branch**: `feat/class-booking-3-bookings` (stacked-to-main; 17 commits, clean tree)

> **Latest verdict**: **PASS WITH WARNINGS** — re-verified after remediation.
> See [Re-Verification (2026-10-21)](#re-verification-2026-10-21). The original
> FAIL verdict is retained below as historical evidence.

## Completeness

| Metric | Value |
|--------|-------|
| Tasks total | 24 (1.1–3.8 = 21 implementation, 4.1–4.3 = 3 open-question items) |
| Tasks complete | 21/21 implementation tasks checked |
| Tasks incomplete | 3 open-question checkboxes (4.1, 4.2, 4.3) — ratification items, not implementation |

All implementation tasks (1.1–3.8) are checked. Tasks 4.1–4.3 are decision
ratifications; 4.1 is satisfied in code (see SUGGESTION), 4.2 and 4.3 are
unratified defaults.

## Build & Tests Execution

**Typecheck**: ✅ Passed
```text
$ npm run typecheck
delta-gim-backend   tsc -p tsconfig.json --noEmit          (clean)
delta-gim-front-end tsc -p tsconfig.json && tsconfig.node.json --noEmit (clean)
exit 0
```

**Lint**: ✅ Passed
```text
$ npm run lint
delta-gim-backend   eslint . --no-error-on-unmatched-pattern   (clean)
delta-gim-front-end eslint . --no-error-on-unmatched-pattern   (clean)
exit 0
```

**Build**: ✅ Passed
```text
$ npm run build
backend  tsc -p tsconfig.build.json            (clean)
frontend vite v8.3.4 build                     ✓ 681 modules transformed
         bundle-size check: every chunk ≤ 500 kB
exit 0
```

**Tests (root)**: ✅ 224 passed / 0 failed / 0 skipped
```text
$ npm test
backend    Test Files  18 passed (18)   Tests  177 passed (177)   15.46s
frontend   Test Files  10 passed (10)   Tests   47 passed (47)     3.77s
exit 0
```

**Tests (per workspace, as requested)**
```text
$ npm test -w delta-gim-backend
Test Files  18 passed (18) | Tests 177 passed (177)   ← matches expected ~177
$ npm test -w delta-gim-front-end
Test Files  10 passed (10) | Tests  47 passed (47)    ← matches expected ~47, unchanged
```

**Format**: ❌ Failed
```text
$ npm run format:check
[warn] delta-gim-backend/src/modules/activities/activity.controller.ts
[warn] delta-gim-backend/src/modules/activities/activity.routes.ts
[warn] delta-gim-backend/src/modules/activities/activity.schemas.ts
[warn] delta-gim-backend/src/modules/sessions/sessions.controller.ts
[warn] delta-gim-backend/src/modules/sessions/sessions.schemas.ts
[warn] delta-gim-backend/tests/integration/sessions.test.ts
[warn] Code style issues found in 6 files. Run Prettier with --write to fix.
exit 1
```

**Coverage**: ➖ Not available (`verify.coverage_threshold: 0`, no coverage provider configured).

## Critical Invariant Evidence

| Invariant | Evidence | Result |
|-----------|----------|--------|
| **No oversell** (`$inc` + `$expr` guard) | `capacity.ts:23-33` single `findOneAndUpdate` predicate `{status:'scheduled', startAt>{$gt:now}, $expr:{$lt:['$bookedCount','$capacity']}}` + `$inc:{bookedCount:1}`. `concurrency.test.ts:68-90`: 20 distinct members vs capacity 5 → exactly 5×201, 15×409 `SESSION_FULL`, `bookedCount === 5`, 5 distinct booking rows. | ✅ PROVEN |
| **One booking per (sessionId, userId)** | `booking.ts:49` `unique {sessionId,userId}`. Runtime: `concurrency.test.ts:92-110` same member ×5 concurrent → 1×201, 4×409 `ALREADY_BOOKED`, `bookedCount === 1`, 1 row. Reactivation keeps the row id (`bookings.test.ts:132-148`). | ✅ PROVEN |
| **Waitlist FIFO + atomic promotion (10-attempt bound)** | `promotion.ts:65-131`: atomic `findOneAndUpdate` claim sorted `{joinedAt:1,_id:1}` before any booking work; `MAX_PROMOTION_ATTEMPTS = 10`; non-bookable candidates `expired`; notification in `try/catch`. Tests: `waitlist.test.ts:285-318` (promoted once), `:320-352` (skip + next promoted), `:354-386` (notification throws, promotion stands), `concurrency.test.ts:112-159` (concurrent cancellations promote distinct waiters, no oversell). | ✅ PROVEN |
| **Idempotent recurrence** | `sessions.service.ts:207-249` unordered `bulkWrite` `$setOnInsert` on the unique tuple, `timestamps:false`; `sessions.test.ts:269-279` re-run → `created:0, skipped:12`, count unchanged; `:281-294` cancelled occurrence never revived. | ✅ PROVEN |
| **DST gap/overlap** | `recurrence.ts:109-121` Luxon zone→UTC. `recurrence.test.ts:50-63` `America/New_York 2027-03-14 02:30` → `2027-03-14T07:30:00.000Z` (shifts forward to local 03:30); `:65-78` `2027-11-07 01:30` → `2027-11-07T05:30:00.000Z` (earlier/EDT instant). | ✅ PROVEN |
| **Tenant isolation** | `request-context.ts:24-36` seeds empty context and never reads `x-tenant-id`; all services take `tenantId` from `req.context` only (`bookings.controller.ts:15-29`, `waitlist.controller.ts:13-27`, `activity.controller.ts:19-25`). Cross-tenant → resource-specific 404: activities, sessions, bookings, waitlist integration tests; spoofed `x-tenant-id` ignored in all four domains. | ✅ PROVEN |
| **RBAC per endpoint** | Routes match the design table: activities writes `admin`; sessions writes `admin|reception`; rosters `reception|coach|admin`; attendance `reception|coach|admin`; member cancel owner-or-`reception|admin` (coach 403); member/self routes token-scoped. Integration tests assert 403 for every gate. | ✅ PROVEN |
| **All routes under `/api`** | `app.ts:91-103`: four routers mounted exactly once on the single `api` router, itself mounted at `apiBase` (default `/api`). Booking/waitlist routers are mounted at the API-router root but only declare `/sessions/...`, `/bookings/...`, `/waitlist/...` paths, so public paths are `/api/...`. | ✅ PROVEN |
| **Capacity-only (no passes/credits/payments)** | `ports.ts` defines no-op `EntitlementPort`; `bookings.service.ts:101-103` explicitly does **not** consult it (`void entitlementPort`). Repo-wide grep finds no pass/credit/payment logic (only comments and unrelated `expiresAt passes` prose). No frontend files changed (`git diff --name-only main..HEAD` → 0 frontend files). | ✅ PROVEN |

## Slice Review Budget (measured)

Changed lines measured with `git diff --numstat`, excluding `openspec/` docs, lockfile, and build output:

| Slice | Files | Additions | Deletions | Total | Tasks forecast | Verdict |
|-------|-------|-----------|-----------|-------|----------------|---------|
| S1 activities (`main..feat/class-booking-1-activities`) | 9 | 731 | 0 | **731** | 350–450 | ❌ 1.6× over forecast, 1.8× over 400 |
| S2 sessions + recurrence (`S1..S2`) | 12 | 1,605 | 0 | **1,605** | 550–700 | ❌ 2.3× over forecast, 4.0× over 400 |
| S3 bookings + waitlist (`S2..S3`) | 22 | 2,618 | 5 | **2,623** | 700–800 | ❌ 3.3× over forecast, 6.6× over 400 |
| Total | 39 | 4,954 | 5 | **4,959** | 1,600–1,950 | ❌ |

Including openspec artifacts: S1 1,916, S2 1,740 (incl. 13 deletions), S3 2,748. The
reported S1 ~730, S2 ~1,608 and S3 ~2,750 figures are confirmed (S3 measures
2,623 code-only / 2,748 with docs).

## Spec Compliance Matrix

Statuses: ✅ COMPLIANT · ⚠️ PARTIAL · ❌ UNTESTED / FAILING.

### activity-catalog (11 scenarios)

| Requirement | Scenario | Test | Result |
|-------------|----------|------|--------|
| Activity Template Records | Admin creates an activity | `activities.test.ts:97` | ✅ |
| Activity Template Records | Invalid template values rejected | `activities.test.ts:112` | ✅ |
| Catalog Read Visibility | Member listing hides inactive | `activities.test.ts:130` | ✅ |
| Catalog Read Visibility | Staff may include inactive | `activities.test.ts:130` | ✅ |
| Activity Write Authorization | Member cannot write the catalog | `activities.test.ts:120` | ✅ |
| Activity Write Authorization | Foreign-tenant coach rejected | `activities.test.ts:213` | ✅ |
| Partial Activity Update | Single-field rename | `activities.test.ts:175` | ✅ |
| Soft-Delete Lifecycle | Delete preserves referenced history | `activities.test.ts:194` | ⚠️ document preserved + idempotent, but no assertion that existing sessions stay readable |
| Soft-Delete Lifecycle | Inactive activity cannot seed new sessions | `sessions.test.ts:174` | ✅ |
| Tenant-Scoped Access | Cross-tenant activity not enumerable | `activities.test.ts:162` | ✅ |
| Tenant-Scoped Access | Spoofed tenant header has no effect | `activities.test.ts:148` | ✅ |

### session-scheduling (14 scenarios)

| Requirement | Scenario | Test | Result |
|-------------|----------|------|--------|
| Scheduled Session Records | One-off inherits defaults | `sessions.test.ts:139` | ✅ |
| Scheduled Session Records | Invalid activity or zone rejected | `sessions.test.ts:160`, `:174` | ✅ |
| Agenda Query | Date-range ordered and bounded | `sessions.test.ts:346` | ✅ |
| Agenda Query | Missing/oversized range rejected | `sessions.test.ts:372` | ✅ |
| Agenda Query | Cancelled sessions opt-in | `sessions.test.ts:346` | ✅ |
| Timezone-Aware Derivation | Spring-forward gap shifts forward | `recurrence.test.ts:50` | ✅ |
| Timezone-Aware Derivation | Fall-back overlap chooses earlier | `recurrence.test.ts:65` | ✅ |
| Weekly Recurrence | Weekly grid materialized | `sessions.test.ts:248`, `recurrence.test.ts:23` | ✅ |
| Weekly Recurrence | Re-running creates no duplicates | `sessions.test.ts:269` | ✅ |
| Weekly Recurrence | Exceptions and horizon limits | `sessions.test.ts:296`, `:313` | ✅ |
| Capacity & Cancellation | Capacity cannot drop below booked | `sessions.test.ts:448` | ✅ |
| Capacity & Cancellation | Delete cancels rather than removes | `sessions.test.ts:481` | ✅ |
| Access Control | Member cannot mutate timetable | `sessions.test.ts:216`, `:467` | ✅ |
| Access Control | Cross-tenant session not enumerable | `sessions.test.ts:418` | ✅ |

### booking-and-waitlist (19 scenarios)

| Requirement | Scenario | Test | Result |
|-------------|----------|------|--------|
| Booking Records | Member books for themselves | `bookings.test.ts:100` | ✅ |
| Booking Records | Body-supplied identity ignored | `bookings.test.ts:100` | ✅ |
| Booking Records | Member list self-scoped and ordered | `bookings.test.ts:193` | ✅ |
| Atomic Capacity | Twenty concurrent on five seats | `concurrency.test.ts:68` | ✅ |
| Atomic Capacity | Reservation failure does not leak seats | `concurrency.test.ts:92` | ⚠️ compensation proven only through the duplicate-key path; no injected generic persistence failure |
| Eligibility / Duplicates | Duplicate booking rejected | `bookings.test.ts:119` | ✅ |
| Eligibility / Duplicates | Re-booking reactivates same row | `bookings.test.ts:132` | ✅ |
| Cancellation / Promotion | Earliest waiter promoted once | `waitlist.test.ts:285` | ✅ |
| Cancellation / Promotion | Non-bookable waiter is skipped | `waitlist.test.ts:320` | ✅ |
| Cancellation / Promotion | Notification failure does not fail cancellation | `waitlist.test.ts:354` | ✅ |
| FIFO Waitlist | Member joins a full session | `waitlist.test.ts:104` | ✅ |
| FIFO Waitlist | Free seat cannot be waitlisted | `waitlist.test.ts:124` | ✅ |
| FIFO Waitlist | Leaving frees the queue without promotion | `waitlist.test.ts:214` | ✅ |
| Roster & Attendance | Coach marks attendance after start | `bookings.test.ts:356` | ✅ |
| Roster & Attendance | Attendance before start rejected | `bookings.test.ts:342` | ✅ |
| Session Cascade | Cascade clears the session | `session-cascade.test.ts:81` | ✅ |
| Session Cascade | **In-flight booking is corrected** | (none found) | ❌ UNTESTED |
| Access Control / Tenancy | Member cannot cancel another's booking | `bookings.test.ts:243` | ✅ |
| Access Control / Tenancy | Cross-tenant booking not enumerable | `bookings.test.ts:285` | ✅ |

### backend-runtime (13 scenarios)

| Requirement | Scenario | Test | Result |
|-------------|----------|------|--------|
| Persistence & Indexes | Duplicate booking insert rejected | `models.test.ts:157` (index) + `concurrency.test.ts:92` (runtime E11000 → `ALREADY_BOOKED`) | ✅ |
| Persistence & Indexes | Only one active waitlist entry allowed | `models.test.ts:186` (index), `waitlist.test.ts:134` | ⚠️ index asserted by declaration and service pre-check; no runtime second-`waiting` insert rejected by E11000 |
| Persistence & Indexes | Indexes are declared with the schemas | `models.test.ts:74-219` | ✅ |
| Timezone Dependency | Dependency installed and importable | `package.json` (luxon ^3.7.2, @types/luxon ^3.7.6), lockfile resolves a single `3.7.2`; `recurrence.test.ts` executes it | ✅ |
| Feature-Module App | Application composes routers and middleware | `api-prefix.test.ts:21`, `health.test.ts` | ✅ |
| Feature-Module App | Credentialed CORS is enabled | (none found) | ❌ UNTESTED (middleware config verified statically in `app.ts:79-85`) |
| Feature-Module App | Auth routes under default prefix | `api-prefix.test.ts:21` | ✅ |
| Feature-Module App | Empty prefix serves proxy-stripped routes | `api-prefix.test.ts:59` | ✅ |
| Feature-Module App | Routes respond only through prefix | `api-prefix.test.ts:28`, `:35` | ✅ |
| Feature-Module App | Class booking routers use same prefix | booking/waitlist tests all use `/api/...` | ⚠️ positive paths proven; the no-prefix `404` half is not asserted for class-booking paths |
| Tenant/Role Contracts | A route can declare a required role | `roles.test.ts:7`, integration 403s | ✅ |
| Tenant/Role Contracts | Untrusted headers cannot set context | `activities.test.ts:148`, `bookings.test.ts:178`, `sessions.test.ts:396` | ✅ |
| Tenant/Role Contracts | Class booking gates enforced before controllers | `activities.test.ts:120`, `sessions.test.ts:216`, `bookings.test.ts:319` | ✅ |

**Compliance summary**: 51/57 COMPLIANT · 4 PARTIAL · 2 UNTESTED.

## Correctness (Static Evidence)

| Requirement | Status | Notes |
|------------|--------|-------|
| Atomic no-oversell reservation | ✅ Implemented | Single-document conditional `$inc`; predicate and increment are inseparable. |
| Guarded release / no negative counter | ✅ Implemented | `releaseSeat` filters `bookedCount > 0`. |
| Reactivate-in-place | ✅ Implemented | `booking-core.ts` reactivate then insert; unique index rejects the loser. |
| Post-insert session re-read | ✅ Implemented | `bookings.service.ts:155-175` cancels the row, releases the seat, returns `SESSION_CANCELLED`. |
| Cancellation cascade | ✅ Implemented | `sessions.service.ts:336-381` flips status, zeroes `bookedCount`, cancels `booked` rows, expires `waiting`. |
| Capacity floor | ✅ Implemented | Atomic `findOneAndUpdate` with `bookedCount: {$lte: capacity}`; null → `409 CAPACITY_BELOW_BOOKED`. |
| Idempotent generation | ✅ Implemented | `$setOnInsert` + unique tuple + `timestamps:false`; no revival. |
| DST policy | ✅ Implemented | Luxon `zone` parsing; `endAt` = instant + real duration. |
| Tenant derived only from token | ✅ Implemented | Context seeded empty; headers never read; every query filters `tenantId`. |
| Role gates | ✅ Implemented | `requireRole` runs before `validate`/controllers on write/staff routes. |
| Capacity-only | ✅ Implemented | No passes/credits/payments code; entitlement port is a no-op and unconsulted. |

## Coherence (Design)

| Decision | Followed? | Notes |
|----------|-----------|-------|
| Template + concrete occurrence documents | ✅ Yes | `Activity` + `ScheduledSession` (`sessions` collection). |
| Materialized weekly grid, not read-time RRULE | ✅ Yes | `recurrence.ts` + `bulkWrite`. |
| Atomic `$inc` + `$expr`, no transaction | ✅ Yes | `capacity.ts`. |
| Instant FIFO promotion (no offer/TTL) | ✅ Yes | `promotion.ts`. |
| Luxon IANA zones with gap-forward/overlap-earlier | ✅ Yes | Exact UTC assertions in unit tests. |
| Capacity-only with `EntitlementPort` no-op | ✅ Yes | Port accepted but deliberately unconsulted. |
| No-op `NotificationPort`, failure never rolls back | ✅ Yes | `try/catch` log-only; test proves it. |
| Four models + indexes as designed | ✅ Yes | All declared indexes match the design table. |
| `router.use(authenticate, requireTenant)` everywhere | ⚠️ Partially | Booking/waitlist routers attach `[authenticate, requireTenant]` per route instead of via `router.use`. Documented deviation; behavior equivalent and preserves the structured 404/`/health`. |
| Declare `/sessions/generate` before `/:id` | ✅ Yes | `sessions.routes.ts:30-38`. |
| Mount each router exactly once under the API base path | ✅ Yes | `app.ts:91-103`. |
| Error catalog | ⚠️ Extended | Added `409 SESSION_CONFLICT` (duplicate occurrence) and `403` for coach cancel, not enumerated in the design error list. |

## Issues Found

### CRITICAL

1. **`booking-and-waitlist` → Session Cancellation Cascade → "In-flight booking is
   corrected" is UNTESTED.** The spec makes it a MUST that a booking which
   reserved capacity just before a session cancellation is cancelled and its seat
   released by the post-insert status re-check. The implementation exists
   (`bookings.service.ts:155-175`), but no test forces that interleaving. The
   existing cascade test only covers already-persisted bookings
   (`session-cascade.test.ts:81`). This is the concurrency path the proposal
   itself flags as a medium risk ("Cancel vs in-flight booking race").
   **Remediation**: one integration test that cancels the session between the
   reservation and the insert (service-level stub or injected hook) asserting the
   booking is `cancelled` with `cancelledBy: session_cancelled`, `bookedCount`
   back to its prior value, and the request returns `409 SESSION_CANCELLED`.

### WARNING

1. **Review budget overage in every slice.** Measured code-only: S1 731, S2 1,605,
   S3 2,623 changed lines vs the 400-line default budget; each exceeded its own
   tasks forecast by 1.6×–3.7× (S3 vs 700–800 forecast = 3.3×). Reviewers get four
   to six times the intended unit. Delivery strategy must remain stacked/chained
   or record an explicit `size:exception`.
2. **`npm run format:check` fails** on 6 files (3 activity module files, 2 session
   module files, `sessions.test.ts`). Runs credit is fine; the formatting gate is
   red and should be green before archive.
3. **"Reservation failure does not leak seats" is only PARTIALLY covered.** The
   duplicate-key compensation path is proven (`concurrency.test.ts:92-110`, count
   returns to 1); a generic persistence failure (e.g. insert throws a non-duplicate
   error) is not exercised. Code releases the seat in both branches, so risk is
   low, but the scenario's first clause ("reservation succeeds but booking
   persistence fails") has no direct test.
4. **Waitlist partial unique index runtime rejection is PARTIALLY covered.**
   `models.test.ts:186` asserts the index declaration; `waitlist.test.ts:134`
   proves the service pre-check. No test inserts two `waiting` documents directly
   to prove MongoDB raises E11000 (or that a new `waiting` row is accepted after
   the previous one is `cancelled`).
5. **"Credentialed CORS is enabled" is UNTESTED.** `app.ts:79-85` configures
   `cors({origin, credentials:true})`, and env validation covers the origin, but no
   request asserts `Access-Control-Allow-Origin` + `Access-Control-Allow-Credentials`.
6. **"Class booking routers use the same prefix" is PARTIALLY covered.** All
   positive paths use `/api/...`; the negative half (`/bookings/me`,
   `/waitlist/me`, `/sessions` without `/api` → structured 404) is only asserted
   generically for `/auth/me` (`api-prefix.test.ts:28`).
7. **"Delete preserves referenced history" is PARTIALLY covered.** Soft delete and
   idempotency are asserted, but the test does not create a session first and then
   prove it remains readable after the activity is deactivated.
8. **Documented design deviation**: booking/waitlist auth guards are per-route
   rather than `router.use`. It is behaviorally equivalent, but it means the
   routers no longer fail closed for any future route added without the guard
   array. Keep the guard helper mandatory in review.

### SUGGESTION

1. **Ratify `coachId: null` dedupe** (tasks 4.2, design Open Questions). Default
   applied: `null` participates in the unique `{tenantId,activityId,coachId,startAt}`
   tuple, so one coach-less occurrence per activity/instant. Confirming this is
   product-visible: a second coach-less manual session at the same instant returns
   `409 SESSION_CONFLICT`.
2. **Ratify cancelled-roster visibility** (tasks 4.3). `GET /sessions/:id/bookings`
   excludes `cancelled` rows and there is no v1 history parameter
   (`bookings.service.ts:265-275`). If reception needs cancellation history, this
   becomes a follow-up.
3. **Close task 4.1**: `@types/luxon` ^3.7.6 is pinned beside `luxon` ^3.7.2
   (single `3.7.2` resolution in the lockfile); the checkbox is stale.
4. **Document `409 SESSION_CONFLICT`** in the design/error catalog; it is a useful
   addition but currently only appears in code and slice-2 notes.
5. **Restrict or document non-member waitlist joins.** The route allows any
   authenticated actor and a promotion test uses a `coach` as a waiter
   (`waitlist.test.ts:333`). The spec only says "a member MAY join"; the design
   says "any authenticated", so this is consistent but worth an explicit product
   decision.
6. **Add a `super_admin` integration case** (role gate bypass + `requireTenant`
   still enforced). Currently only the roles unit and generic gates are covered.

## Verdict

**FAIL** — every critical invariant requested was proven at runtime (no oversell,
single booking per pair, FIFO/atomic promotion, idempotent recurrence, DST, tenant
isolation, RBAC, `/api` mounting, capacity-only), and all 224 tests pass, but one
required scenario — the in-flight booking vs. session-cancellation correction — has
no covering test, which is CRITICAL under the verification contract. Add that test
and run `prettier --write` on the six listed files, then re-verify for PASS WITH
WARNINGS.

---

# Re-Verification (2026-10-21)

**Scope**: Targeted re-verification after the remediation commits
`921cd7a` (race test), `6d366ac` (prettier), `fcc3851` (docs/task close).
**HEAD**: `fcc3851` on `feat/class-booking-3-bookings` (17 commits, working tree clean).
**Mode**: Standard (Strict TDD `false`).
**Artifact store**: openspec (this file; no Engram artifact written).

## Remediation Evidence

**Build & quality gates — all re-executed on the current HEAD**

| Command | Result | Evidence |
|---------|--------|----------|
| `npm run typecheck` | ✅ exit 0 | backend + frontend `tsc --noEmit` clean |
| `npm run lint` | ✅ exit 0 | both workspaces clean |
| `npm test` | ✅ exit 0 | backend 18 files / **178** tests; frontend 10 files / **47** tests = **225 passed** |
| `npm run build` | ✅ exit 0 | backend `tsc -p tsconfig.build.json`; frontend Vite ✓ 681 modules; bundle check ≤ 500 kB |
| `npm run format:check` | ✅ exit 0 | `All matched files use Prettier code style!` |
| `npm test -w delta-gim-backend` | ✅ exit 0 | 18 files / **178** passed (matches ~178 expectation; was 177) |
| `npm test -w delta-gim-front-end` | ✅ exit 0 | 10 files / **47** passed (matches ~47 expectation; unchanged) |

## CRITICAL Resolution

The previously untested scenario now has a passing covering test:

`delta-gim-backend/tests/integration/session-cascade.test.ts:128`
→ `booking vs. session cancellation race > cancels an in-flight booking and releases its reserved seat`

Targeted run (`vitest run tests/integration/session-cascade.test.ts --reporter=verbose`):

```text
✓ DELETE /api/sessions/:id cascade > cancels bookings, expires waiters, and zeroes the counter
✓ DELETE /api/sessions/:id cascade > is idempotent when cancelling an already cancelled session
✓ booking vs. session cancellation race > cancels an in-flight booking and releases its reserved seat
Test Files 1 passed (1) | Tests 3 passed (3)
```

**Does it genuinely exercise the post-insert re-check?** Yes — verified two ways:

1. **By inspection.** `book()` reserves the seat (`bookings.service.ts:130`), then
   inserts the row (`:141`), then re-reads the session and branches at `:162`.
   The test spies on `BookingModel.create` (the insert boundary used by
   `booking-core.ts:56`) and flips the session to `cancelled` **without touching
   `bookedCount`**, which is still `1` from `reserveSeat`. Therefore the only code
   path that can (a) return `409 SESSION_CANCELLED`, (b) mark the just-created row
   `cancelled` with `cancelledBy: 'session_cancelled'`, and (c) return
   `bookedCount` to `0` is the `:162` branch. Each assertion is uniquely tied to
   that branch.
2. **By temporary disable-and-restore.** `bookings.service.ts:162` was temporarily
   changed to `if (false as boolean) {` and the targeted test was run:

   ```text
   × cancels an in-flight booking and releases its reserved seat
     AssertionError: expected 201 to be 409
   Test Files 1 failed (1) | Tests 1 failed | 2 skipped
   ```

   The failure confirms the test detects removal of the branch (request succeeds
   with 201 and the seat/row are never corrected). The file was restored with
   `git checkout --`, `git status` is clean, and the targeted test passes again
   after restoration. No production code was left modified.

**Result**: scenario is now ✅ COMPLIANT.

## Updated Spec Compliance Delta

| Requirement | Scenario | Test | Previous | Now |
|-------------|----------|------|----------|-----|
| Session Cascade | In-flight booking is corrected | `session-cascade.test.ts:128` | ❌ UNTESTED | ✅ COMPLIANT |

**Compliance summary**: **52/57 COMPLIANT · 4 PARTIAL · 1 UNTESTED** (was 51/4/2).
The only remaining UNTESTED scenario is "Credentialed CORS is enabled"
(`backend-runtime`, statically verified, WARNING below).

## Remaining Issues (unchanged unless noted)

### CRITICAL
None. The single CRITICAL from the original report is resolved and proven above.

### WARNING
1. **Review budget overage in every slice.** Re-measured S3 code-only
   (`feat/class-booking-2-sessions..HEAD`): 28 files, 2,681 additions / 38
   deletions = **2,719 changed lines** vs the 400-line default budget (6.8×) and
   the 700–800 forecast (3.4×). S1 and S2 figures from the original report stand.
   Delivery must remain stacked/chained or record an explicit `size:exception`.
2. **"Reservation failure does not leak seats" is PARTIALLY covered.** Only the
   duplicate-key compensation path is proven; a generic non-duplicate persistence
   failure is not injected (code releases the seat in both branches).
3. **Waitlist partial unique index runtime rejection is PARTIALLY covered.**
   Declaration asserted + service pre-check proven; no direct second-`waiting`
   insert to observe E11000.
4. **"Credentialed CORS is enabled" is UNTESTED at runtime.** Config verified
   statically in `app.ts:79-85`.
5. **"Class booking routers use the same prefix" is PARTIALLY covered.** Positive
   `/api/...` paths proven; the no-prefix structured 404 half is only asserted for
   `/auth/me`.
6. **"Delete preserves referenced history" is PARTIALLY covered.** Soft delete and
   idempotency asserted; no session-created-then-still-readable assertion.
7. **Documented design deviation**: booking/waitlist auth guards are per-route
   instead of `router.use`; keep the guard helper mandatory in review.

### SUGGESTION
1. **Ratify `coachId: null` dedupe** (task 4.2). Default: one coach-less
   occurrence per `(tenantId, activityId, startAt)`; a duplicate returns
   `409 SESSION_CONFLICT`.
2. **Ratify cancelled-roster visibility** (task 4.3). Roster excludes `cancelled`
   rows and has no v1 history parameter.
3. **Close task 4.1** — ✅ done in `fcc3851` (`@types/luxon` ^3.7.6 pinned beside
   `luxon` ^3.7.2; single 3.7.2 lockfile resolution). Resolved; no action needed.
4. **Document `409 SESSION_CONFLICT`** in the design/error catalog.
5. **Restrict or document non-member waitlist joins** (any authenticated actor may
   join per design; explicit product decision recommended).
6. **Add a `super_admin` integration case** (role gate bypass + `requireTenant`).
7. **Note on remediation churn**: the prettier commit touched S1/S2 files, so they
   now also appear in the S2..S3 diff range. Cosmetic only, no behavior change.

## Re-Verification Verdict

**PASS WITH WARNINGS** — the CRITICAL in-flight cancellation-race scenario is now
covered by a passing integration test whose branch dependency was independently
proven by disable-and-restore; `format:check` is green; all gates pass
(typecheck, lint, build) and all 225 tests pass (178 backend + 47 frontend).
Remaining items are non-blocking coverage WARNINGs, review-budget overage, and
product-ratification SUGGESTIONs. Archive is unblocked once the remaining
WARNINGs/SUGGESTIONs are accepted or tracked.
