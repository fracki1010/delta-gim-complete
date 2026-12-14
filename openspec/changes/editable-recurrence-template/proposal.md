# Proposal: editable recurrence template

## Intent

Admins edit a weekly recurrence (the "template") in place. Changes apply to the
template's future occurrences instead of forcing a delete-and-recreate. Today a
recurrence can only be stopped or deleted (`session-scheduling`), and a change
of time, coach or capacity means rebuilding the whole series by hand.

## Scope

- New admin endpoint `PATCH /sessions/rules/:id` that edits `startTime`,
  `coachId`, and `capacity` of a recurrence.
- Changes apply to the template's occurrences that start after the edit
  (`from-now` scope). Past occurrences are never touched.
- Admin UI in the staff schedule page to edit a recurrence card.

## Out of scope

- Changing the weekdays, the activity, or the duration of a template.
- Editing a single occurrence. `PATCH /sessions/:id` keeps its current behaviour.
- Changing the single-session time-edit behaviour, which keeps preserving
  bookings. See the design note on this conflict.

## Business rules (agreed)

1. A **time change** on a template cancels future occurrences that already have
   members booked. Each booked member gets their credit or pass refunded and a
   notification (same path as a session cancellation). Members rebook on the new
   time.
2. Edits apply to the template's future occurrences ("esta y las siguientes").
3. Lowering `capacity` below the booked count of any future occurrence is
   **blocked**: the whole edit is rejected with `409 CAPACITY_BELOW_BOOKED`.
   Nothing is changed.
4. Only `admin` may edit a template.
5. A **coach change** notifies the members booked on the affected occurrences.
   A **capacity increase** applies silently.

## Rollback plan

- The edit is a single rule update plus per-occurrence updates. If it fails
  mid-way, the endpoint reports the failure; occurrences already cancelled keep
  the cancellation (same as `DELETE /sessions/:id`). Revert the change by
  redeploying the previous image; the data shape is unchanged (no migration).
- The feature adds an endpoint and a UI action only. Existing data is not
  rewritten.
