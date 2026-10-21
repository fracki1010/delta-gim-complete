# Delta for user-provisioning

## ADDED Requirements

### Requirement: User Identity Records

The backend SHALL persist users keyed by Google subject (`googleId`, unique and sparse) with a unique lowercase `email`, optional `tenantId`, a `roles` array, and a `status` of `active`, `pending`, or `disabled`. Profile fields (`name`, `givenName`, `familyName`, `avatarUrl`, `emailVerified`, `lastLoginAt`) SHALL be stored and refreshed on login.

#### Scenario: First identity is persisted

- GIVEN a verified Google identity not yet stored
- WHEN authentication completes
- THEN a user record SHALL be created with the Google subject as identity key

#### Scenario: Returning identity reuses the record

- GIVEN an existing user with the same `googleId`
- WHEN they authenticate again
- THEN their profile and `lastLoginAt` SHALL be updated
- AND no duplicate record SHALL be created

### Requirement: Invitation Records

The backend SHALL persist invitations containing a lowercase `email`, `tenantId`, `role`, `invitedBy`, `status` (`pending`, `accepted`, `revoked`, `expired`), and `expiresAt`. Invitations MUST be unique per tenant and email and SHALL expire automatically.

#### Scenario: Expired invitation does not provision

- GIVEN a pending invitation past `expiresAt`
- WHEN a matching email logs in
- THEN it SHALL NOT grant tenant or role
- AND the user SHALL follow the pending-approval path

### Requirement: Invite-First Provisioning

When a verified email matches a valid pending invitation, the user SHALL be provisioned `active` with the invitation's `tenantId` and `role`, and the invitation SHALL be marked `accepted`.

#### Scenario: Invited email inherits tenant and role

- GIVEN a valid invitation for `coach@example.com` in tenant A with role `coach`
- WHEN that Google identity logs in
- THEN the user SHALL have tenant A and role `coach`
- AND the invitation SHALL become `accepted`

### Requirement: Pending-Approval Fallback

A verified email without a valid invitation and not on the bootstrap allowlist MUST create a `pending` user with no tenant and no roles. Authentication MUST NOT issue a session for a pending or disabled account.

#### Scenario: Unknown email becomes pending

- GIVEN no invitation and an email not on the allowlist
- WHEN the identity logs in
- THEN a user with status `pending`, no tenant, and no roles SHALL exist
- AND the response SHALL report approval is pending without session cookies

#### Scenario: Pending or disabled account cannot log in

- GIVEN a user with status `pending` or `disabled`
- WHEN they attempt login or refresh
- THEN the response SHALL be `403`
- AND no session cookies SHALL be issued

### Requirement: Super Admin Bootstrap

The backend SHALL read `SUPER_ADMIN_EMAILS` from environment configuration. A verified email on that allowlist MUST be provisioned `active` with the `super_admin` role, optionally with a configured default tenant.

#### Scenario: Allowlisted email becomes super_admin

- GIVEN an email present in `SUPER_ADMIN_EMAILS`
- WHEN that identity logs in
- THEN the user SHALL be `active` with role `super_admin`

### Requirement: Refresh Token Records

Refresh tokens MUST be persisted server-side as hashes with `userId`, `tenantId`, expiry, and revocation state, and MUST be removable on logout. Raw refresh tokens MUST NOT be stored.

#### Scenario: Logout revokes the stored session

- GIVEN an active session
- WHEN the user logs out
- THEN the stored refresh record SHALL be revoked
- AND the raw token SHALL NOT appear in storage
