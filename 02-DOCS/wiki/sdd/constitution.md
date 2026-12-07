---
type: constitution
title: delta-gim — Constitution
description: Non-negotiable rules for the delta-gim monorepo (gym bookings, shifts and cash). Ratified v1.0.0.
tags: [sdd, constitution]
timestamp: 2026-12-07T22:00:00Z
topic: sdd
status: ratified
version: v1.0.0
ratified: 2026-12-07
---

# delta-gim — Constitution

> Ratified by the owner on 2026-12-07 as v1.0.0.
> Each principle is a rule later phases must obey. Where enforcement does not exist yet, the principle says so.

## Scope

Product: gym class booking and waitlist (`openspec/specs/`), plus shift and cash control.
Monorepo: `delta-gim-backend/` (Node.js, Express, MongoDB) and `delta-gim-front-end/` (React, Vite, TanStack Query, MUI).
Living specs: `openspec/` (see principle 7). Rules here override convenience.

## 1. Stack canon

1. **Node.js 22 or newer.** Pinned by `engines.node` in the root `package.json`.
2. **TypeScript in strict mode in every workspace.** Inherits `strict: true` from `tsconfig.base.json`. Enforced by `npm run typecheck` in CI.
3. **Stack changes need an amendment.** Adding or replacing a framework, database or auth provider is a MINOR amendment, recorded in the log below.

## 2. Quality bar

4. **CI is the merge gate.** `npm run typecheck`, `npm run lint`, `npm test` and `npm run build` must pass on every pull request and on every push to `main` (`.github/workflows/ci.yml`).
5. **TDD is mandatory for shifts and cash.** Booking capacity, overlap checks, waitlist promotion, cash movements and cash closing are written test-first: a failing test is seen before the implementation. Enforced in review (`review`, risk tier 2), not by tooling.
6. **Other code needs tests, not test-first.** A change that alters behaviour adds or updates a test. Enforced by review.
7. **Formatting passes Prettier.** `npm run format:check` must pass in CI (`.github/workflows/ci.yml`).

## 3. Conventions

8. **Commit format: gitmoji plus Conventional Commits, no AI attribution.** Example: `🔧 chore(rsc): configure rsc harness`. Enforced by the gitmoji guard (`.rsc/gitmoji-guard.mjs`). Commits carry no `Co-Authored-By` or generated-with footer.
9. **Specs live in `openspec/`.** Scenarios use Given/When/Then and RFC 2119 keywords (MUST, SHALL, SHOULD, MAY), as set in `openspec/config.yaml`. A behaviour change updates its spec in the same change. The harness spec home is not used for product specs.

## 4. Branching & shipping

10. **Work lands straight on `main`.** No branch or pull request is required by the harness. A risky change (cash, shifts, auth, health data) still goes through the risk review in principle 5.

## 5. Security & privacy floor

11. **Google Identity is the only sign-in.** Every ID token is verified server-side (signature, issuer, audience, expiry) before a session exists. Enforced in `delta-gim-backend/src/auth/google-verifier.ts`.
12. **Only these Google profile fields are stored:** `sub`, email, name, given name, family name and picture. Any other field from Google needs an amendment.
13. **Health data is a special category.** `healthRecord` and `medicalExpiresAt` MUST be encrypted at rest with AES-256-GCM, using the key in `HEALTH_DATA_KEY`, and MUST NOT appear in logs, URLs, QR payloads or error messages. Enforced by `delta-gim-backend/src/lib/health-data.ts` (seal and open) and `src/lib/field-crypto.ts`. The key is required at boot.
14. **Health data is read only by roles that need it.** Access is limited by role on the server. A member reads only their own record.
15. **Retention: health data is cleared 12 months after the account is disabled.** The clock is `disabledAt`. Enforced by `purgeExpiredHealthRecords` (`delta-gim-backend/src/modules/users/health-retention.ts`), documented in `docs/retention.md`. The account itself is kept.
16. **Secrets are never committed.** Credentials load from environment variables; `.env` files stay out of git.

## 6. UX / accessibility floor

17. **Accessibility target: WCAG 2.2 AA.** Confirmed by the owner.

## 7. Performance budgets

18. **The frontend bundle must pass its budget.** `npm run build` runs `scripts/check-bundle-size.mjs` and fails when the budget is exceeded.

## 8. Knowledge & decisions

19. **Significant decisions are logged** in `02-DOCS/wiki/harness/decisions.md`, with date, options considered and the reason.
20. **Git authorship is the human's.** Commits and PRs are authored by the configured git user.

## Definition of Done

A change is ready to merge when:

- CI passes (principle 4).
- Shift and cash logic has a test written first (principle 5).
- Behaviour changes update their `openspec/` spec (principle 9).
- No secret is committed (principle 16).
- Health data touched by the change follows principles 13 to 15.
- Bundle budget holds (principle 18).

## Gaps before v1.0.0 is ratified

None open. Every principle is enforced in code or CI. Existing dev-only health records must be cleared before the first run of the new code, because they are stored as plaintext.

## Amendment log (append-only)

| Date       | Version           | Change                                                                                                             | Why                                                    |
| ---------- | ----------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| 2026-12-07 | draft             | Draft generated by `rsc onboard`.                                                                                  | The SDD floor needs a constitution.                    |
| 2026-12-07 | v1.0.0 (proposed) | Full draft from the owner interview: stack, quality bar, conventions, security, health data, retention, DoD.       | Pending owner ratification.                            |
| 2026-12-07 | v1.0.0 (proposed) | Closed gaps: Prettier added to CI (principle 7); health retention clock `disabledAt` and purge job (principle 15). | Owner chose the clock: 12 months from disabled.        |
| 2026-12-07 | v1.0.0 (proposed) | Health fields encrypted at rest (AES-256-GCM, key in `HEALTH_DATA_KEY`); principle 13 closed.                      | Owner chose env variable; dev data only, no migration. |
| 2026-12-07 | v1.0.0            | Ratified by the owner. Status changed from draft to ratified.                                                      | Owner approved the full v1.0.0 draft.                  |
