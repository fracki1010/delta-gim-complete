# REVIEW.md — delta-gim

Ratified with the constitution. Current version: v1.0.0 (proposed, pending owner ratification).
Read this before reviewing any change in this repository.

## Output format

Start every review summary with a count, before anything else:
`N findings: X blockers, Y nits`.

## What failure looks like here

Report these as blockers when a diff can cause them:

- **Double booking or overbooking.** Booking capacity, overlap checks and waitlist promotion break the rule that a session never exceeds its capacity and a member never holds two overlapping sessions (`delta-gim-backend/src/modules/bookings`, `waitlist`).
- **Cash that does not balance or applies twice.** A cash movement or closing that a retry can apply again, or that changes the total without a matching entry (`src/modules/cash`).
- **Cross-tenant access.** Any query, update or lookup that does not filter by `tenantId`. Foreign ids must return the same 404 as unknown ids.
- **Health data leaking.** `healthRecord` or `medicalExpiresAt` returned to a role that must not see it, written in plaintext, logged, put in a URL or in a QR payload, or read without `revealUser`, `openHealthRecord` or `openMedicalExpiry`. Coaches receive only the medical alert flag, never the conditions.
- **Accepted tokens without checks.** A session created without verifying the Google ID token, or a disabled user (`status: 'disabled'`) still able to act.
- **Google fields beyond principle 12.** Any new stored field from the Google profile.
- **Retention that deletes the account.** `purgeExpiredHealthRecords` must clear only health fields. Deleting the user is a blocker.
- **Ciphertext format changes without a version.** Any change to the `v1:` format in `field-crypto.ts` needs a new version prefix and a migration plan.

## Paths to skip

- Generated or installed output: `node_modules/`, `dist/`, `build/`, `coverage/`, `.firebase/`.
- Lock files: `package-lock.json`.
- rsc-managed files, reviewed by the rsc maintainers and not by product review: `.claude/`, `.rsc/`, `.rsc.json`, `01-TOOLS/_TEMPLATE/`, `02-DOCS/wiki/harness/`.

## Nit cap

At most **3 nits** per review. Report the three most useful and drop the rest. Blockers are never capped.

## Always-human paths

A change that touches these paths must not merge without a person approving it, even when the risk tier is low:

- `delta-gim-backend/src/auth/`: sign-in and tokens.
- `delta-gim-backend/src/modules/cash/`: cash control.
- `delta-gim-backend/src/modules/passes/`: credit balances.
- `delta-gim-backend/src/modules/health/`, `src/lib/health-data.ts`, `src/lib/field-crypto.ts`, and `src/modules/users/health-retention.ts`: health data.
- `.github/workflows/`: CI.
- `deploy/`, `docker-compose.prod.yml`, `firebase*.json`: production configuration.

Enforcement: `.rsc/sello-config.json` raises the cash, passes, health and infrastructure paths to tier 2. The auth and CI paths are already tier 2 by rsc's built-in table. The file keeps `"enabled": false`, so the ship gate stays off until someone sets it to `true`.
