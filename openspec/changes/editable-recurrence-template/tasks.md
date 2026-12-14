# Tasks: editable recurrence template

## 1. Backend

1. Add `updateRuleBody` schema (`startTime`, `coachId`, `capacity`, all optional, at least one required).
2. Add `updateRule` to the sessions service: find the rule, compute affected occurrences (`ruleId`, `startAt > now`, `status: scheduled`).
3. Pre-check capacity against `bookedCount` for all affected occurrences; return `409 CAPACITY_BELOW_BOOKED` before any write.
4. Apply `coachId` and `capacity` changes in place; notify booked members on coach change only.
5. For `startTime` changes: cancel affected occurrences with bookings through the existing `remove` cascade; cancel empty ones directly; update the rule; reset `materializedThrough` so future occurrences regenerate at the new time.
6. Add `PATCH /sessions/rules/:id` route with `requireRole('admin')` and `validate`.

## 2. Tests

7. Integration tests for each scenario in the delta spec (follow, capacity block, time change refund/notify, role check).
8. Confirm `GET /sessions/rules` reflects the new `startTime`.

## 3. Frontend

9. Add an edit action on each recurrence card (admin only) with a form for time, coach and capacity.
10. Show the confirmation text for time changes that will cancel booked classes.
11. Surface `CAPACITY_BELOW_BOOKED` as a readable error.

## 4. Verification

12. Run backend tests and the frontend build; report results.
13. Log the decision in `02-DOCS/wiki/sdd/decisions.md`.
