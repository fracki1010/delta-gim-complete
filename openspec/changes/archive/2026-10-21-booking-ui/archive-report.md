# Archive Report: booking-ui

**Change**: booking-ui
**Archived to**: `openspec/changes/archive/2026-10-21-booking-ui/`
**Archive date**: 2026-10-21
**Artifact store mode**: openspec
**Verification verdict**: PASS WITH WARNINGS (Pass 2 re-verification; 0 CRITICAL issues remaining)
**SDD cycle**: Complete — proposal → spec → design → tasks → apply → verify → archive.

## Task Completion Gate

- Archived `tasks.md`: 23 implementation checkboxes (1.1–1.12, 2.1–2.7, 3.1–3.4) — **all checked `[x]`** (23/23).
- `apply-progress.md` carries one unchecked line under "Remaining Tasks":
  `- [ ] None — slices 1–3 implemented and the verify CRITICAL findings are remediated.`
  This is a placeholder line stating that no tasks remain, **not an implementation
  task**. It is intentionally left unchecked and is not a stale checkbox.
- No stale implementation checkbox was found, so no archive-time reconciliation was
  performed and none was needed.
- `verify-report.md` (Pass 2, supersedes Pass 1) reports **0 CRITICAL**. The three
  Pass 1 CRITICAL untested `frontend-shell` chrome scenarios were remediated by
  `8ac2ed6` and re-verified with passing, non-vacuous tests. Archive is not blocked.

## Specs Synced

| Domain | Action | Details |
|---|---|---|
| `member-booking-ui` | Created | No main spec existed. The delta was promoted to a full spec: header `# Delta for member-booking-ui` → `# member-booking-ui Specification`, and the `## ADDED Requirements` wrapper became `## Requirements`. All 6 requirements and 13 scenarios copied verbatim. |
| `frontend-shell` | Updated | 1 modified requirement (*Role-Gated Routing Skeleton*) replaced in place: the `/member` booking index, Mis Clases route, Coach/Ayuda destinations, member guard, and lazy member routes were merged, and the 2 new scenarios (*Member routes resolve to booking surfaces*, *Guest cannot reach booking*) were added, taking it from 3 to 5 scenarios. The delta's `(Previously: ...)` provenance line is preserved. 1 added requirement (*Member App Shell Chrome*, 3 scenarios) appended at the end of the Requirements section. |

**Merge mechanics**: For the new domain the delta was promoted without a `## Purpose`
section — the delta contained none and no prose was invented. For `frontend-shell`
the modified requirement block replaced its existing counterpart wholesale (all 3
pre-existing scenarios kept, plus 2 new ones); the added requirement was appended
after the last existing requirement (*Route-Level Code Splitting and Chunk Budget*).
No `REMOVED` or `RENAMED` requirements existed in either delta.

**Preservation check**: all 10 pre-existing `frontend-shell` requirements remain
present (Vite React TypeScript Shell, Material UI Theme Tokens, TanStack Query
Provider, Query-Key Factory, Role-Gated Routing Skeleton, Base API Client, Auth
State Provision, Google Login Entry, Logout Affordance, Route-Level Code Splitting
and Chunk Budget), plus Member App Shell Chrome → **11 requirements / 30 scenarios**
(was 10 / 25).

**Requirement/scenario totals after sync**: `member-booking-ui` 6/13,
`frontend-shell` 11/30.

## Archive Contents

- `proposal.md` ✅
- `exploration.md` ✅ (optional)
- `specs/member-booking-ui/spec.md` ✅ (delta)
- `specs/frontend-shell/spec.md` ✅ (delta)
- `design.md` ✅
- `tasks.md` ✅ (23/23 implementation tasks complete)
- `apply-progress.md` ✅
- `verify-report.md` ✅ (Pass 1 FAIL retained as history + Pass 2 PASS WITH WARNINGS)
- `archive-report.md` ✅ (this file)

The active `openspec/changes/` directory now contains only `archive/`.

## Source of Truth Updated

- `openspec/specs/member-booking-ui/spec.md` (created)
- `openspec/specs/frontend-shell/spec.md` (updated)

## Quality Gate at Archive

`npm run format:check` → **exit 0** (`All matched files use Prettier code style!`),
run at archive time after the spec sync and archive move. The verify report already
records typecheck, lint, test (91 frontend + 178 backend = 269), build with
bundle-size check, and `format:check` all passing on the archived tip.

## Review Workload Overages (recorded, NOT fixed)

Every slice exceeded the 400-line default review budget. Measured in
`verify-report.md` with `git diff --numstat` over the implemented commit ranges
(previous slice tip → slice tip):

| Slice | Range | Total changed lines | vs 400 budget |
|---|---|---|---|
| S1 Shell + agenda | `c8a05e8..f245e75` | ~1,351 | 3.4× |
| S2 Booking + waitlist | `f245e75..d4f9a6c` | ~1,557 (784 code/tests + 773 docs) | 3.9× |
| S3 Mis Clases | `d4f9a6c..f9d6973` | ~687 (610 code/tests + 77 docs) | 1.7× |

`tasks.md` forecast ~1,000 changed lines total; actual code+test volume was ~2,745
lines (~3,537 including artifacts). Delivery remained force-chained /
stacked-to-main, which satisfies the delivery guard, but each slice still demanded
a large review. The post-verify remediation commits were within budget (`8ac2ed6`
93 lines, `b1bdf5e` 70 lines). No code was reorganized during archive.

## Partial Coverage (recorded, NOT fixed)

From `verify-report.md` (Pass 2): **18/21 scenarios COMPLIANT, 3 PARTIAL, 0
UNTESTED**. The three PARTIAL scenarios are non-blocking and unchanged from Pass 1:

1. **`member-booking-ui` / "Week change refetches once"** — week navigation is
   exercised, but no test asserts exactly one agenda request after the week change.
2. **`member-booking-ui` / "Free seat" (`SESSION_AVAILABLE`)** — the copy map is
   tested; the behavioral flow (join attempt on a session with free spots → prompt
   to book, no entry appears) is not.
3. **`member-booking-ui` / "Non-member blocked"** — guard-level tests and router
   wiring exist, but no route-level test renders `/member` or `/member/mis-clases`
   as an authenticated non-member.

## Documented Deviations / Known Gaps (recorded, NOT fixed)

1. **Neutral coach name/avatar and waitlist-depth placeholders** — cards show
   "Coach to be announced" and never fabricate waitlist depth, per the spec's
   "MUST NOT be fabricated" rule. Real coach data and agenda enrichment are planned
   for the follow-up change `booking-agenda-enrichment`.
2. **"Class details unavailable" fallback** — `GET /bookings/me` and
   `GET /waitlist/me` return only `sessionId`, so `MisClasesPage` resolves time,
   location, and activity from a 91-day agenda window (backend cap 92 days).
   Bookings or waitlist entries outside that window render a neutral
   "Class details unavailable" row instead of issuing extra requests. Consider a
   batched session lookup or an enrichment endpoint later.
3. **Modal-timezone grouping edge case** — `resolveAgendaTimeZone` groups by the
   modal session timezone, not each session's own zone. Correct for uniform gym
   zones; a mixed-timezone week could bucket a session on the wrong local day.
   Carried as an open question from `design.md`.
4. **WhatsApp deep-link URL is a placeholder** — `WhatsAppBanner` uses a literal
   `https://wa.me/` base with no number; the support destination is pending the gym
   number.
5. **Passes/credits pill hidden** — no passes/credits UI renders in the member
   feature; the pill stays hidden pending the `passes-and-credits` change.
6. **"Booking…" pending label** — a documented, user-visible deviation from the
   optimistic "Booked" label; it improves in-flight feedback and breaks no scenario.

## Delivery / Git State

The repository has **no git remote**. The three chained slices exist only as local
commits on `feat/booking-ui-1-shell-agenda`, `feat/booking-ui-2-mutations`, and
`feat/booking-ui-3-mis-clases` (stacked to `main`), plus two remediation commits and
four documentation commits. No PR was opened and nothing was pushed or deployed.
The spec sync and archive move performed by this phase are **not committed** — the
working tree holds the new `openspec/specs/member-booking-ui/`, the updated
`openspec/specs/frontend-shell/spec.md`, and the moved change folder.

## Traceability

| Artifact | Path |
|---|---|
| Proposal | `openspec/changes/archive/2026-10-21-booking-ui/proposal.md` |
| Delta specs | `openspec/changes/archive/2026-10-21-booking-ui/specs/**` |
| Design | `openspec/changes/archive/2026-10-21-booking-ui/design.md` |
| Tasks | `openspec/changes/archive/2026-10-21-booking-ui/tasks.md` |
| Apply progress | `openspec/changes/archive/2026-10-21-booking-ui/apply-progress.md` |
| Verify report | `openspec/changes/archive/2026-10-21-booking-ui/verify-report.md` |
| Main specs (synced) | `openspec/specs/{member-booking-ui,frontend-shell}/spec.md` |
