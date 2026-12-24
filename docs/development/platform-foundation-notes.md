# Platform Foundation — Technology and Identity Notes

These notes capture the technology responsibilities, identity data model, and provisioning flow. The identity foundation below is now represented in the Prisma schema and migration; some downstream workflows are still future module work.

## Technology responsibilities

| Technology | Responsibility |
| --- | --- |
| Next.js | Frontend and role-based portals |
| NestJS | Backend and API endpoints |
| Supabase Auth | Login, registration, email verification, and authentication identity |
| PostgreSQL | Primary relational database |
| SQL | Database query language and operations |
| Prisma | Typed ORM, schema, and migrations |
| Supabase Storage | Documents, images, and uploads, subject to private access policy |
| Redis + BullMQ | Background jobs when actual workload requires a queue |

The queue is deliberately deferred until module workflows need asynchronous processing. Invitation delivery uses Supabase Auth, while invitation metadata and lifecycle state are persisted in the `Invitation` table. A NestJS timer expires sent invites and prevents access after expiry; pending invites can be revoked from school people management.

## Identity and provisioning data

| Concept | Intended purpose | Current implementation |
| --- | --- | --- |
| Tenant | Organisation-level isolation boundary | `Organisation` is the tenant; there is no separate `Tenant` table |
| Organisation | Shared administration and tenant policy boundary | Implemented |
| School | Registered school identity within an organisation | Implemented; UUID primary key and unique human-readable `schoolCode` |
| Campus | Physical or virtual school location | Implemented; each belongs to a school |
| School application | Request awaiting platform review | Implemented |
| Profile | Application-level person record associated with auth identity | Implemented; linked to organisation and school memberships when users submit or accept an application/invitation |
| Membership | User’s relationship to a scoped organisation or school | Implemented as separate organisation and school membership records |
| Roles | Organisation administrator, school administrator, teacher, student, parent | Implemented as reusable scoped `Role` rows, linked to memberships through `MembershipRole`; legacy role columns remain as compatibility fields |
| Permissions | Individual access rights | Implemented through `Permission` and `RolePermission`; organisation/school management checks resolve required permission codes server-side |
| Membership roles | Multiple roles assigned to one scoped membership | Implemented through `MembershipRole`; database check requires exactly one organisation or school membership per assignment |
| Invitations | Secure, expiring account invitation workflow | Implemented as durable `Invitation` records with send, failure, expiry, revocation, and acceptance state; Supabase owns the secret/token |
| Teacher profile | Teacher-specific information | Implemented as `TeacherProfile`, linked to a school membership with school-scoped staff codes |
| Student profile | Student-specific information | Implemented as `StudentProfile`, linked to the school student record and optionally to a shared `Profile` after sign-in |
| Guardian relationship | Parent-to-student relationship and scoped access | Implemented as a school-scoped link with explicit permission flags and pending/active state; the parent workspace returns verified links and filters academic details by permission |
| Audit log | Important administrative activity | `AuditEvent` implemented; future work may add retention and actor/profile relationships |

### Multiple memberships and roles

One Supabase auth user may belong to multiple organisations and schools. A user may hold different roles in each scope. Authorization must resolve every membership against the requested organisation, school, campus, and action on the server. Do not infer a user’s active school or role from a global user record or client-supplied role value.

An auth user can have multiple organisation and school memberships. Each membership can carry multiple role assignments through `MembershipRole`; permissions come from the assigned roles. Guardian permissions remain relationship-scoped, since a parent's access can differ by child. Auth identity remains in Supabase; `Profile` is the application-level person record.

## Identifier policy

- Use UUID primary keys for internal references.
- Keep human-readable organisation, school, campus, teacher, and student identifiers as separate unique values.
- Scope teacher and student codes to their school unless a product requirement establishes global uniqueness.
- The supplied `SS-2027-000001`, `TCH-0001`, and `STU-0001` values are examples, not approved formats. The current school code is `SS-` plus random hexadecimal; sequence/year formats need a separate product decision and concurrency-safe allocation design.
- School codes are globally unique. Student login IDs and student numbers, and teacher staff codes, are unique within a school. UUIDs remain the internal primary keys.

## API mapping

Keep the existing versionable NestJS routes as the actual contracts. Similar operations currently use:

| Purpose | Current route |
| --- | --- |
| Submit application | `POST /school-applications` |
| Applicant’s latest application | `GET /school-applications/mine` |
| List pending review | `GET /platform/school-applications` |
| Platform review detail | `GET /platform/school-applications/:id` |
| Approve / reject | `POST /platform/school-applications/:id/approve` and `/reject` |
| Public school directory | `GET /schools` |
| Public school details | `GET /schools/:slug` |
| Verify scoped workspace membership | `GET /schools/:slug/access/:role` |
| Accept an authenticated school invitation | `POST /invitations/accept` |
| List/add schools under an organisation | `GET` and `POST /organisations/:slug/schools` |
| Retry a school administrator invitation | `POST /organisations/:slug/schools/:schoolId/invite-admin` |
| Existing people management and JSON batch import | `GET /schools/:schoolSlug/people` and `POST /schools/:schoolSlug/people/import` |

Supabase Auth owns registration, verification, invitation secrets, and authentication endpoints. NestJS persists invitation metadata and enforces membership and permission rules; it does not persist the provider's invite token. Do not duplicate auth-provider registration under NestJS without an explicit provider boundary and token/session design.

## Provisioning workflow

1. Representative registers and verifies email with Supabase Auth.
2. Representative submits organisation, first school, first campus, location, and administrator email.
3. A platform operator reviews the pending application.
4. Approval creates the organisation, initial organisation membership, school, campus, school administrator membership, and audit events in one database transaction.
5. An administrator invitation is sent or marked for retry. Repeated approval cannot provision a second hierarchy.
6. The administrator accepts and enters the school workspace.
7. The school is activated by an authorised operator and appears in discovery only when discoverable.
8. Academic setup and people import happen in later modules. Teacher invitations, student records, and guardian links are managed under the school-scoped People module.

## Identifier examples

The following are illustrative values, not a promise of a specific public sequence format:

| Record | Example | Use |
| --- | --- | --- |
| Approved school code | `SS-2027-000001` | Human-readable school identifier; current implementation uses `SS-` plus random hexadecimal |
| Tenant / organisation | `ten_8f21…` | Illustrative external reference; internal organisation ID is a UUID |
| School | `sch_71a2…` | Illustrative external reference; internal school ID is a UUID |
| Campus | `cam_12b8…` | Illustrative external reference; internal campus ID is a UUID |
| Administrator | `usr_93c1…` | Illustrative auth/user reference; internal application profile and membership IDs are UUIDs |
| Teacher | `TCH-0001` | Human-readable staff code, unique within a school |
| Student | `STU-0001` | Human-readable student login ID, unique within a school |
