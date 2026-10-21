# activity-catalog Specification

## Purpose

Reusable activity templates (the "what" of the timetable): staff-authored, member-readable, tenant-scoped, and referenced by `scheduled-session` occurrences.

## ADDED Requirements

### Requirement: Activity Template Records

The backend SHALL persist activity templates scoped to a tenant with `name` (required), `description?`, `category` (`cross | cycle | other`), `durationMinutes` (integer ≥ 1), `defaultCapacity` (integer ≥ 1), `defaultCoachId?`, `location?`, `zone?`, `color?` (`#RRGGBB`), `icon?` (Material Symbols name), and `isActive` (default `true`). `defaultCoachId`, when present, MUST reference a user holding `coach` in the same tenant.

#### Scenario: Admin creates an activity

- GIVEN an authenticated `admin` with a tenant
- WHEN they `POST /activities` with valid fields
- THEN the response SHALL be `201` with the created activity
- AND it SHALL carry the token-derived `tenantId` and `isActive: true`

#### Scenario: Invalid template values are rejected

- GIVEN a create request with `category: "yoga"` or `durationMinutes: 0`
- WHEN it reaches validation
- THEN the response SHALL be `400 VALIDATION_ERROR`
- AND no activity SHALL be persisted

### Requirement: Catalog Read Visibility

Any authenticated actor with a tenant SHALL list and read that tenant's active activities. Staff (`reception`, `coach`, `admin`, `super_admin`) MAY request `includeInactive=true`; members MUST NOT receive inactive activities.

#### Scenario: Member listing hides inactive templates

- GIVEN tenant activities with one inactive template
- WHEN a `member` calls `GET /activities`
- THEN only `isActive: true` activities SHALL be returned

#### Scenario: Staff may include inactive templates

- GIVEN the same tenant data
- WHEN a `reception` actor calls `GET /activities?includeInactive=true`
- THEN both active and inactive templates SHALL be returned

### Requirement: Activity Write Authorization

Creating, updating, and deactivating activities MUST require `admin` or `super_admin`. Any other authenticated role MUST receive `403` and no mutation SHALL occur. An unknown or foreign-tenant `defaultCoachId` MUST yield `404 COACH_NOT_FOUND`.

#### Scenario: Member cannot write the catalog

- GIVEN an authenticated `member`
- WHEN they `POST /activities` or `PATCH /activities/:id`
- THEN the response SHALL be `403`
- AND the catalog SHALL remain unchanged

#### Scenario: Foreign-tenant coach is rejected

- GIVEN a coach belonging to another tenant
- WHEN an admin assigns it as `defaultCoachId`
- THEN the response SHALL be `404 COACH_NOT_FOUND`

### Requirement: Partial Activity Update

`PATCH` SHALL apply only supplied fields and MUST leave all other fields untouched. Out-of-domain values MUST be rejected with `400`.

#### Scenario: Single-field rename

- GIVEN an existing activity with a capacity and color
- WHEN an admin PATCHes only `{ "name": "CrossFit Open" }`
- THEN `name` SHALL change
- AND `defaultCapacity`, `color`, and `isActive` SHALL be unchanged

### Requirement: Soft-Delete Lifecycle

`DELETE` SHALL set `isActive: false` and MUST NOT remove the document, so existing sessions keep resolving. Deleting an already inactive activity SHALL be idempotent (`204`). Creating a session for an inactive activity MUST fail with `409 ACTIVITY_INACTIVE`.

#### Scenario: Delete preserves referenced history

- GIVEN an activity referenced by scheduled sessions
- WHEN an admin deletes it
- THEN the response SHALL be `204` and `isActive` SHALL be `false`
- AND those sessions SHALL still be readable

#### Scenario: Inactive activity cannot seed new sessions

- GIVEN an inactive activity
- WHEN a staff actor creates a session for it
- THEN the response SHALL be `409 ACTIVITY_INACTIVE`

### Requirement: Tenant-Scoped Activity Access

Every activity read and write MUST filter by the token-derived `tenantId`. Body or header tenant values MUST be ignored. Identifiers from another tenant MUST respond `404 ACTIVITY_NOT_FOUND`.

#### Scenario: Cross-tenant activity is not enumerable

- GIVEN an activity owned by tenant B
- WHEN a tenant A actor requests `GET /activities/:id`
- THEN the response SHALL be `404 ACTIVITY_NOT_FOUND`

#### Scenario: Spoofed tenant header has no effect

- GIVEN a token for tenant A and a request header `x-tenant-id: B`
- WHEN the actor lists activities
- THEN only tenant A activities SHALL be returned
