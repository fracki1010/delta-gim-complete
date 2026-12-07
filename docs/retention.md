# Data retention policy

This document records the retention windows enforced by the backend. All
windows are measured from the moment a record becomes terminal, not from its
creation time.

## Notifications

- **Window:** 90 days after a notification is read (`readAt`).
- **Mechanism:** a TTL index on `Notification.readAt`
  (`NOTIFICATION_READ_RETENTION_DAYS`) removes documents automatically once the
  window elapses. Unread notifications have a `null` `readAt` and are never
  collected by the TTL index.
- **Deterministic path:** `purgeReadNotifications(cutoff)` in
  `src/modules/notifications/notifications-retention.ts` performs the same
  deletion synchronously for operators or scheduled jobs that cannot wait for
  the MongoDB TTL monitor (which runs roughly once per minute).

## Waitlist

- **Window:** 90 days after a waitlist entry reaches a terminal state
  (`cancelled`, `expired`, or `promoted`).
- **Clock:** `updatedAt`, which every terminal transition refreshes.
- **Mechanism:** `purgeTerminalWaitlistEntries(cutoff)` in
  `src/modules/waitlist/waitlist-retention.ts` deletes only terminal rows older
  than the cutoff. `waiting` rows are always kept because they still occupy the
  FIFO queue.

Both helpers are safe to call repeatedly and return the number of deleted rows
for job reporting. They are not scheduled in-process; run them from the
platform scheduler or a maintenance task.

## Registration invites

Registration invites are deliberately **not** auto-expired. A revoked invite
keeps its row (`revokedAt`) so admins can see what was shared and when it was
disabled; an expired invite stays visible until an operator prunes it. Deletion
is an explicit operational decision, not an automatic policy.

## Member health data

- **Window:** 12 months after the member's account becomes `disabled`.
- **Clock:** `disabledAt` on the user. The backend sets it whenever a member
  is disabled and clears it when the member is reactivated.
- **Scope:** only `healthRecord` and `medicalExpiresAt` are removed. The user
  account stays, so history and audit references keep resolving.
- **Mechanism:** `purgeExpiredHealthRecords(cutoff)` in
  `delta-gim-backend/src/modules/users/health-retention.ts` clears the fields of
  disabled members older than the cutoff. It is not scheduled in-process; run
  it from the platform scheduler or a maintenance task.
- **Legacy accounts:** members disabled before `disabledAt` existed have no
  clock and are skipped. An operator must set `disabledAt` on them before the
  policy can apply.
