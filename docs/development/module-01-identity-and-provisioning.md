# Module 1 — Identity, Authentication, and School Provisioning

**Status:** In implementation
**Architecture:** Modular monolith  
**Tenant boundary:** Organisation/group  
**Hierarchy:** Organisation → School/legal entity → Campus
**Application naming:** Separate organisation and first school names; an organisation may enter the same value for both.
**Supporting notes:** [Platform foundation notes](platform-foundation-notes.md) · [Provisioning flow](../architecture/SmartSchools_Identity_Provisioning.mmd) · [Conceptual identity model](../architecture/SmartSchools_Identity_Data_Model.mmd)

## Product outcome

A verified school representative can apply to join SmartSchools. A platform operator reviews the application. Approval provisions a private organisation and its first school and campus, then invites the designated school administrator. The administrator accepts access, completes initial setup, and an authorised operator activates the school for discovery and use.

An organisation may later contain multiple schools/legal entities. Each school may contain multiple campuses. The pilot can begin with one school and two campuses without making the organisation and school the same entity in the data model.

## Scope

### Included

- Verified applicant identity and school application submission, including organisation/school names, campus and street address, school type and ownership, and representative contact details
- Platform-operator application review, approval, and rejection
- Organisation, school, and initial campus provisioning
- School administrator invitation and activation
- Organisation, school, and campus membership scope
- Role and permission checks enforced by the API
- Audit trail for review, provisioning, invitation, and activation
- School directory visibility only after activation and explicit discoverability

### Excluded from this module

- Bulk teacher, student, and guardian onboarding
- Academic structure beyond the initial campus setup needed for provisioning
- Curriculum, assessment, finance, attendance, or AI capabilities

## Target domain model

| Entity | Responsibility | Scope |
| --- | --- | --- |
| Organisation | Tenant boundary, shared administration, and subscription/security policy boundary | Tenant |
| School | Legal or operating school entity within an organisation | School |
| Campus | Physical or virtual location belonging to a school | Campus |
| User identity | Authentication identity independent of school membership | Platform identity |
| Organisation membership | Organisation-level role and access | Organisation |
| School membership | School-level role and access | School |
| School application | Reviewed request to provision an organisation and initial school | Platform workflow |
| Invitation | Expiring, auditable invitation to activate a scoped membership | Organisation or school |

Existing academic and operational records remain school-scoped. Their tenant is resolved through the owning school’s organisation. Campus-specific records must reference a campus that belongs to that school. Client-provided IDs never establish access by themselves.

## Provisioning workflow

1. Applicant signs in and verifies their email.
2. Applicant submits organisation, initial school, first campus name and location, and administrator details.
3. Platform operator reviews the application and records approval or rejection.
4. Approval transaction creates the organisation, school, initial campus, pending administrator membership, application outcome, and audit event.
5. Invitation delivery runs as a retryable side effect; failure remains visible and can be retried without reprovisioning records.
6. Administrator accepts the invitation and activates their membership.
7. Administrator completes school setup; an authorised operator activates the school and controls directory discoverability.

The approval and provisioning records must be idempotent. A repeated approval request must not create duplicate organisations, schools, campuses, memberships, or invitations.

## API contract (draft)

Keep the existing route family where possible and add explicit organisation scope to the new records. The active organisation and membership are resolved on the server from the authenticated user and requested school scope.

| Method and route | Purpose | Access |
| --- | --- | --- |
| `POST /school-applications` | Submit organisation, first school, campus, and administrator details | Verified applicant |
| `GET /school-applications/mine` | Read the applicant’s latest application and provisioning state | Applicant |
| `GET /school-applications/:id` | Read an application owned by the caller | Applicant |
| `GET /platform/school-applications` | Review the pending queue | Platform operator |
| `GET /platform/school-applications/:id` | Read full application and provisioned records | Platform operator |
| `POST /platform/school-applications/:id/approve` | Approve and provision idempotently | Platform operator |
| `POST /platform/school-applications/:id/reject` | Reject with a recorded reason | Platform operator |
| `GET /platform/organisations` | Search provisioned tenant organisations | Platform operator |
| `GET /platform/schools` | Review schools, activation, discoverability, and invitation state | Platform operator |
| `POST /platform/schools/:id/invite-admin` | Retry a failed or expired administrator invitation | Platform operator |
| `POST /platform/schools/:id/activate` | Activate a school after setup | Platform operator |
| `POST /invitations/accept` | Explicitly accept a valid invitation after Supabase authentication | Invited member |
| `GET /organisations/:slug/schools` | List schools and campuses in the caller’s organisation | Organisation administrator |
| `POST /organisations/:slug/schools` | Add a school/legal entity and its first campus | Organisation administrator |
| `POST /organisations/:slug/schools/:schoolId/invite-admin` | Retry a school administrator invitation | Organisation administrator |
| `GET /schools/:slug/setup` | Read school setup and its campuses | School administrator |
| `POST /schools/:slug/setup/campuses` | Add a campus to that school | School administrator |

API responses should use stable IDs and scoped slugs as appropriate. They must not expose invitation secrets, internal auth-provider tokens, or data belonging to unverified scopes. OpenAPI coverage remains to be implemented.

## Migration outline (draft)

1. Add `Organisation` and `OrganisationMembership` without changing current school IDs.
2. Add the required `organisationId` ownership to `School` and backfill one organisation for each existing school, preserving its existing membership and campus relationships.
3. Keep school-scoped academic records keyed by `schoolId`; derive their tenant boundary through `School.organisationId` and enforce that join in authorization. Add direct tenant IDs only where needed for database policy, query safety, or performance, with a documented invariant.
4. Update application approval to create organisation → school → initial campus and scoped memberships atomically.
5. Update auth guards and service authorization to resolve organisation and school memberships from persisted records, never client role claims.
6. Preserve old endpoints as compatibility aliases during frontend rollout; remove them only after all clients have moved and invitation links remain supported.
7. Verify backfill counts, ownership invariants, access paths, and rollback before applying the migration outside development.

## Authorization baseline

- Platform operators may review applications and activate schools.
- The verified applicant becomes an active organisation administrator at provisioning.
- Organisation administrators may manage school setup within their organisation. The designated first school administrator receives a separate school membership and invitation when needed.
- School administrators may manage their school and its campuses only.
- Campus scope is checked for campus-restricted actions and records.
- Membership and role are loaded and validated server-side for the active scope.
- Sensitive application review, role changes, invitation actions, and activation are audited.

## Implementation note

Before this module work, the current `School` model was used as both tenant and school entity. School memberships and school-owned data referenced it directly. `Campus` was already a child of `School`. This first implementation slice adds `Organisation` and `OrganisationMembership`, links each school to its organisation, and provisions an initial campus during application approval.

The migration preserves existing school IDs and school-scoped records, backfills one organisation per existing school, and creates organisation administrator memberships from existing school administrators and approved applicants. It has been applied to the production database and the local development database; invitation workflow checks use a separate disposable local database.

## Remaining design work

- Confirm the data backfill and invitation behavior against a staging database before deployment.
- Define whether a school can be shared across organisations. Default proposal: no; each school belongs to exactly one organisation.
- Define campus address, code, main-campus rules, and lifecycle constraints.
- Define whether school activation is per school or organisation. Default proposal: per school, with directory visibility per school.
- Local checks now cover invitation email handoff to Mailpit, acceptance, expiry, revocation, delivery failure, and school-scoped service authorization. See [Local invitation verification](local-invitation-verification.md).
- The onboarding form now captures the school address, ownership, and representative contact, and the operator console can load full application details before approval. The end-to-end local onboarding check provisions and activates a disposable school.
- Still verify invitation delivery through the production email configuration and the deployed Vercel expiry schedule after the next deployment.
- Add organisation-level invitation management and explicit membership suspension before expanding organisation administration.
- Keep tenant and permission checks as a required acceptance item for each future domain module and background worker.

## Acceptance criteria

- An approved application creates exactly one organisation, one school, one initial campus, and one correctly scoped administrator membership.
- A pending or rejected application creates no active or discoverable school.
- An administrator cannot read or modify another organisation’s or school’s records by changing URL, body, or query identifiers.
- A school administrator cannot administer a sibling school unless separately granted membership.
- Campus references are validated against the active school.
- Invitation retries do not duplicate provisioning and are recorded in audit history.
- School discovery exposes only active, discoverable schools.
- Existing records and valid school access survive the migration.
