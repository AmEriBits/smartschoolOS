# SmartSchools Master Development Checklist

Build the ecosystem as one connected platform, completing one properly engineered module at a time. Keep the modular monolith and shared identity, tenant, and permission foundations.

## Module 1 — Identity, Authentication, and School Provisioning

### Product and architecture
- [x] Use the organisation/group as the tenant boundary.
- [x] Model the hierarchy as organisation → school/legal entity → campus.
- [x] Collect separate organisation and first school names in the application.
- [x] Collect the initial campus name and location during the application.
- [x] Define organisation, school, campus, user, membership, role, invitation, and application lifecycles.
- [x] Define which actions require organisation scope and which require school or campus scope.
- [x] Define the school application approval, provisioning, invitation, and activation workflow.
- [ ] Define duplicate application, organisation, school, and campus handling.
- [x] Define audit events and recovery behavior for partial invitation delivery.
- [x] Record the multi-membership / multi-role rule: one auth user may have many scoped membership rows.
- [x] Add first-class profiles and durable invitation metadata; the auth provider retains invitation secrets.
- [x] Add reusable roles, permissions, role-permission links, and membership-role assignments.

### Data and API
- [x] Finalize the initial relational model and migration path from the current School-as-tenant schema.
- [ ] Define versioned OpenAPI contracts for applications, review, provisioning, invitations, and school selection.
- [x] Define server-side organisation and school membership resolution for implemented onboarding/setup paths.
- [x] Apply tenant and membership resolution to current school, teacher, student, parent, setup, and people routes; repeat this gate as new modules are built.
- [x] Scope current school and campus record lookups and background invitation expiry by their owning membership/school.

### Implementation
- [x] Implement schema and migration.
- [x] Implement application review and organisation/school/first-campus provisioning.
- [x] Add explicit invitation acceptance, profile linking, guardian onboarding, expiry/revocation, and permission checks for current school workspaces.
- [ ] Add organisation-level invitation management and membership suspension; verify invitation expiry, revocation, and parent access edge cases.
- [x] Update school onboarding and platform-console experiences.
- [x] Integrate application form, API, authentication, and administrator invitation flow.
- [ ] Verify permissions, isolation, retries, and edge cases.
- [ ] Confirm acceptance criteria before starting Module 2.

## Module 2 — School Structure and People Management

- [ ] Academic years, terms, grades, classes, and campus structure
- [x] Teacher profile records and invitations; assignments are implemented. Bulk import remains open.
- [x] Student profiles, school-scoped login identifiers, and enrolments. Bulk import remains open.
- [x] Guardian invitations, verified child links, relationship permissions, and a read-only parent workspace for permitted academic enrolment details.
- [x] Add school-scoped JSON batch import for students and teacher invitation records.
- [ ] Audit, access checks, integration, and acceptance

## Module 3 — Smart Academics

- [ ] Subjects and class assignments
- [ ] Teacher assignments
- [ ] Academic records and assessments
- [ ] API, frontend, permissions, integration, and acceptance

## Module 4 — Curriculum Intelligence

- [ ] Curriculum source uploads and versioning
- [ ] Extraction and AI-assisted mapping
- [ ] Educator review and approval
- [ ] Retrieval boundaries, provenance, evaluation, and acceptance

## Module 5 — AI Learning OS and Smart Teacher

- [ ] Build on approved curriculum, student records, assessments, and learning history
- [ ] Tutor, teacher preparation, learning profiles, and recommendations
- [ ] Human approval, safety, evaluation, permissions, and acceptance

## Remaining ecosystem

- [ ] STEM and innovation
- [ ] Classroom and family platform
- [ ] Finance and payments
- [ ] Attendance and transport
- [ ] Timetabling and operations
- [ ] Engagement and future pathways
- [ ] Shared analytics, integrations, and platform operations

## Delivery gate for every module

1. Product thinking
2. Architecture and data model
3. API contracts
4. Backend
5. Frontend
6. Integration
7. Testing and security checks
8. Acceptance criteria and completion review
