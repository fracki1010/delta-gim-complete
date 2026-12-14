# 2026-12-14 — Editable recurrence templates and deploy gate

## Done
- Admins can edit a recurrence template (time, coach, capacity) from Recurrencias activas. Commit 8779e40.
- Time changes cancel booked future occurrences with refunds and notices; capacity below bookings is blocked; coach changes notify booked members (`session_updated`).
- Component tests for the edit dialog. Commit e06c8af.
- Backend suite: 58 files, 629 tests passing. Front-end suite: 404 passing once; one `admin-schedule` test failed in a full run and passed in three isolated runs.
- Deploy gate drafted: `test` stage in `delta-gim-backend/Dockerfile` and `scripts/auto-deploy.sh` (cron on the server).

## Open
- A single-session time change keeps bookings; a template time change cancels them. Not aligned yet (see `02-DOCS/wiki/sdd/decisions.md`).
- The `docker build --target test` gate passed locally: 58 files, 629 tests.
- Production Atlas password needs rotation (owner action).
- Cobro proposal needs payment method, validity and real infrastructure invoices (owner action).

## Relevant files
- delta-gim-backend/src/modules/sessions/sessions.service.ts — `updateRule`
- delta-gim-front-end/src/features/staff/components/RuleEditDialog.tsx
- openspec/changes/editable-recurrence-template/
