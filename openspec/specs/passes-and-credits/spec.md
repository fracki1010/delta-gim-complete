# passes-and-credits Specification

## Purpose

Tenant-scoped pass/credit ledger that lets reception grant credit bundles to members and lets bookings charge and refund credits. Passes expire; there are no in-app payments.

## Requirements

### Requirement: Pass Ledger

The backend SHALL persist passes with `tenantId`, `userId`, `remaining` (integer `>= 0`), `expiresAt`, `grantedBy`, `type`, `createdAt`, and `updatedAt`. A pass is **active** only when `expiresAt > now` and `remaining > 0`. Every query MUST filter by the token-derived `tenantId`, and foreign-tenant identifiers MUST return `404`. `remaining` MUST never go below zero.

#### Scenario: Pass stores tenant and grant metadata

- GIVEN reception grants a pass to a member
- WHEN it is persisted
- THEN it SHALL carry the tenant, the member, `remaining`, `expiresAt`, and `grantedBy`

#### Scenario: Foreign-tenant pass is not readable

- GIVEN a pass owned by tenant B
- WHEN a tenant A staff member requests it
- THEN the response SHALL be `404`

### Requirement: Granting Passes

`POST /passes` MUST require `reception`, `admin`, or `super_admin`. It MUST validate a positive credit amount and a future `expiresAt`, and MUST reject an unknown member with a clear error (`MEMBER_NOT_FOUND`). A non-future expiry MUST be rejected (`PASS_EXPIRY_INVALID`).

#### Scenario: Reception grants a pass

- GIVEN a member in the tenant
- WHEN reception grants 5 credits expiring in the future
- THEN the response SHALL be created with `remaining: 5`

#### Scenario: Past expiry is rejected

- GIVEN a grant with `expiresAt` in the past
- WHEN reception submits it
- THEN the response SHALL reject with `PASS_EXPIRY_INVALID`

### Requirement: Atomic Credit Consumption

Booking creation (direct or via waitlist promotion) MUST consume exactly one credit from an active pass using a single-document atomic conditional update guarded by `remaining > 0` and `expiresAt > now`. Concurrent bookings MUST NOT drive `remaining` negative. When no usable pass exists the booking MUST be rejected with `409 NO_ACTIVE_PASS`.

#### Scenario: Credit is charged on booking

- GIVEN a member with 3 credits on an active pass
- WHEN they book a session
- THEN `remaining` SHALL be 2
- AND the booking SHALL reference the charged pass

#### Scenario: Concurrent bookings never overspend

- GIVEN a member with 1 credit
- WHEN two bookings are attempted concurrently
- THEN exactly one SHALL succeed
- AND `remaining` SHALL be 0, never negative

#### Scenario: Booking without a pass is rejected

- GIVEN a member with no active pass
- WHEN they attempt to book
- THEN the response SHALL be `409 NO_ACTIVE_PASS`
- AND no booking SHALL be created

### Requirement: Refunds

Cancelling a booking, or cancelling the session it belongs to, MUST refund the consumed credit exactly once, even under retries. A booking MUST NOT be refunded twice.

#### Scenario: Cancellation refunds the credit

- GIVEN a booking that consumed one credit
- WHEN the member cancels
- THEN the pass `remaining` SHALL increase by one

#### Scenario: Refund is idempotent

- GIVEN a cancelled booking already refunded
- WHEN cancellation is processed again
- THEN no additional credit SHALL be added

### Requirement: Member Summary and Access Control

`GET /passes/me` SHALL return the actor's passes plus a summary `{ availableCredits, activePasses, nextExpiresAt }`, self-scoped to the token actor. `GET /passes/user/:userId` SHALL be staff-only (`reception`, `admin`, `super_admin`). Members MUST NOT read another member's passes.

#### Scenario: Member sees own summary

- GIVEN a member with two active passes holding 3 credits total
- WHEN they call `GET /passes/me`
- THEN `availableCredits` SHALL be 3

#### Scenario: Member cannot read another member's passes

- GIVEN a member requesting another member's passes
- THEN the response SHALL be `403`
