# SDD decisions — delta-gim

Append-only log. Each entry records the date, the options considered, and the reason.

## 2026-12-07 — Product specs live in openspec/

- **Decision:** product specs (behaviour and acceptance) are written in `openspec/specs/` and changed in `openspec/changes/`. They are not written under `02-DOCS/wiki/sdd/specs/`.
- **Options considered:**
  1. `openspec/` as the spec home (chosen). It already holds 14 product specs and its CI rules.
  2. `02-DOCS/wiki/sdd/specs/` as the spec home, the rsc default. It would split the product specs across two trees.
- **Reason:** the owner confirmed the existing product specs are still valid. The constitution (principle 9) already names `openspec/` as the spec home.
- **Applies to:** the `specify` skill and any later phase. Read `openspec/config.yaml` for the conventions. Use Given/When/Then and RFC 2119 keywords.

## 2026-12-14 — Editable recurrence templates apply to future occurrences

- **Decision:** an admin edits a recurrence template in place (`PATCH /sessions/rules/:id`, admin only). Changes apply to occurrences that start after the edit. A time change cancels booked occurrences with refunds and notices, then regenerates at the new time. Lowering capacity below any affected booking count is blocked as a whole. A coach change notifies booked members; a capacity increase is silent.
- **Options considered:**
  1. Keep the delete-and-recreate flow, with a shorter generation window (no code change).
  2. Editable template with future-occurrence propagation (chosen).
- **Reason:** the owner runs one gym and wants to change a weekly slot without rebuilding it. Time changes cancel with refunds, so members are never silently moved.
- **Known conflict:** the single-occurrence edit (`PATCH /sessions/:id`) still preserves bookings when the time changes. Only template edits cancel them. Decide whether to align them.
- **Applies to:** `openspec/changes/editable-recurrence-template/`, `session-scheduling` requirements, and the `session_updated` notification type.

## 2026-12-17 — Consent signature and online payments are out of scope

- **Decision:** the owner rejects two backlog items: a digital consent signature at registration, and online payment of passes through a payment provider. Neither is built now, and no provider is chosen.
- **Options considered:**
  1. Keep both on the backlog for a later decision (not chosen; the owner said no).
  2. Drop both from the current plan (chosen).
- **Reason:** the owner does not want these items at this stage. Payment handling would also require a fiscal decision that the owner has not made.
- **Applies to:** the improvement plan from the 2026-12-17 audit. Web push (`02-DOCS/raw/features/push-web.md`) is unaffected and stays inert until VAPID keys are configured.

## 2026-12-17 — Booking cutoff defaults to 60 minutes

- **Decision:** members can book or join a waitlist up to 60 minutes before a class starts. The owner can change it per gym in Configuración (0 to 10080 minutes).
- **Options considered:**
  1. Close at class start, as before (default 0).
  2. Close 60 minutes before start (chosen).
- **Reason:** the owner wants members to book until one hour before the class. This changes behavior for every gym that keeps the default.
- **Applies to:** `bookingCutoffMinutes` in the tenant settings model, the booking and waitlist gate in `booking-cutoff.ts`, and the settings page.
