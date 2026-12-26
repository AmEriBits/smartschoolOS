# SmartSchools

SmartSchools is a connected school platform for academics, AI-supported learning, teaching, school operations, families, and future pathways.

## Monorepo

- `apps/web` — Next.js public website, school discovery, authenticated school applications and tenant role entry.
- `apps/platform-console` — Internal SmartSchools operations console for authorized application review and tenant activation.
- `apps/api` — NestJS modular backend foundation.
- `packages/*` — Shared contracts and UI can be added here as product surfaces grow.
- `infra` — Local development services and deployment infrastructure.

School-facing roles share one Next.js app and school portal entry, while the platform operator console is a separate app. This keeps school identity, navigation and access flows together while isolating the higher-privilege platform surface.

## Get started

Requirements: Node.js 20.9+, npm, and Docker (for local data services).

```bash
npm install
cp .env.example .env
npm run dev
```

The website and school entry use `http://localhost:3000` by default (the current local demo uses port `3003`); the platform console runs at `http://localhost:3002`; the API health endpoint is `http://localhost:4000/api/health`.

Start local Postgres (with pgvector) and Redis when needed. Postgres is published on port `55432` by default to avoid common host PostgreSQL conflicts:

```bash
npm run infra:up
npm run db:migrate --workspace=@smartschools/api
```

## Local mobile preview

The Expo app is in `apps/mobile/`. In a normal terminal, run `pnpm dev:mobile` and open the app in a compatible simulator or development build. To view the responsive mobile screens in a browser without starting Metro's watcher, build a static web copy and serve it:

```sh
pnpm --filter @smartschools/mobile exec expo export --platform web
python3 -m http.server 3001 --bind 0.0.0.0 --directory apps/mobile/dist
```

Then open `http://localhost:3001`. The current Codex shell reports a macOS watcher limit for Metro, so the static export is the verified mobile browser preview here.

### Supabase setup

The onboarding flow uses Supabase Auth and PostgreSQL. Create a Supabase project, then configure:

- In the repository-root `.env`, set `DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `WEB_ORIGIN`, `SCHOOL_PORTAL_ORIGIN`, and `PLATFORM_CONSOLE_URL`. Use the Supabase pooler URL for `DATABASE_URL` in serverless deployments and a direct or session-pooler URL for `DIRECT_URL` migrations. The service-role key is server-only and must never use a `NEXT_PUBLIC_` name. `SUPABASE_ANON_KEY` remains a supported legacy alternative to `SUPABASE_PUBLISHABLE_KEY`.
- In the web and Platform Console runtime environments, set `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. `NEXT_PUBLIC_SUPABASE_ANON_KEY` remains a supported legacy alternative. For local Next.js development, put these in `apps/web/.env.local` and `apps/platform-console/.env.local`; use Vercel environment settings for deployments.
- Enable email sign-in and add local and production app URL patterns to Supabase Auth’s allowed redirect URLs. The local `supabase/config.jsonc` allows the web app and platform console origins; restart the local Supabase stack after changing Auth config. Password recovery returns to the console, while school-admin invitations return to `/s/{schoolSlug}/workspace/school-admin`.
- Configure API CORS `WEB_ORIGIN` with the allowed public web origins, separated by commas. The origin in `PLATFORM_CONSOLE_URL` and `SCHOOL_PORTAL_ORIGIN` is also allowed by API CORS; keep the console URL set to its deployed origin.

Supabase Auth accounts do not automatically receive platform access. To bootstrap the first super-admin, create and confirm the account in Supabase Auth, copy that exact user's UUID, set it with the same email as `PLATFORM_OPERATOR_USER_ID` and `PLATFORM_OPERATOR_EMAIL` in the uncommitted root `.env`, and run:

```bash
npm run db:seed-operator --workspace=@smartschools/api
```

Run this command from a trusted environment connected to the API database. It registers the existing account and does not send another verification email. After bootstrap, use the Platform Console to invite additional operators.

Existing active operators become super-admins when the role migration is applied, preserving access and allowing a bootstrap administrator to manage accounts. Super-admins can invite individual operators, assign either the `SUPER_ADMIN` or `OPERATOR` role, and revoke access; operators keep school-management permissions but cannot manage operator accounts. Each invitation is delivered by email, and the final active super-admin cannot revoke their own account. Operator actions are audited.

Approval creates a private onboarding tenant. The first administrator is either assigned from the verified applicant account or invited to the administrator email entered on the application. After the administrator accepts access, an operator activates the school and chooses whether it is listed publicly. Activation and directory visibility are separate; an active private school remains reachable through its direct portal or invitation link.

## Product direction

Build in stages: tenant provisioning and secure school membership; school structure; curriculum intelligence; assessment and mastery; personalized learning and teacher tools; student and family experiences; then operations, finance, and physical innovation infrastructure. Curriculum extraction, official assessment outcomes, and AI-generated teaching resources require human review and approval.

### Master principle

**Build the common foundation once. Let every SmartSchools module reuse it.** Add capabilities through bounded modules and replaceable integrations, rather than rebuilding identity, student data, curriculum, or permissions for each feature. Shared services should have clear contracts and tenant-aware access controls so product modules can evolve independently without fragmenting the platform's source of truth.

### Shared intelligence layer

AI and analytics are shared platform capabilities, not isolated feature implementations. Product modules use the common intelligence layer and approved, permission-scoped data:

- **Curriculum ingestion and knowledge engine:** turn approved curricula and resources into structured, versioned, searchable knowledge with source provenance.
- **Curriculum knowledge graph:** represent subjects, topics, concepts, objectives, skills, prerequisites, and cross-subject relationships.
- **Student learning model:** maintain mastery estimates, learning history, misconceptions, interests, and evidence-backed progress.
- **Assessment intelligence:** interpret assessment outcomes and estimate topic and concept mastery.
- **Recommendation engine:** select appropriate next learning actions, practice, resources, and teacher interventions.
- **AI tutor and specialist agents:** provide curriculum-grounded tutoring, teacher support, assessment assistance, project support, and pathway exploration.
- **Retrieval-augmented generation (RAG):** retrieve approved curriculum and school resources to ground AI responses.
- **AI orchestration:** route requests across replaceable model providers and manage prompts, context, cost, retries, and evaluation.
- **Teacher intelligence:** surface class trends, students who may need support, and relevant resource suggestions.
- **Analytics:** provide academic, engagement, attendance, financial, and operational insights.
- **Optimisation engines:** solve timetable constraints and optimise transport routes and estimated arrival times.
- **AI safety and evaluation:** apply age-appropriate controls, evaluate and monitor outputs, and support human review and escalation.

Keep student models evidence-based and appropriately scoped; AI recommendations support learners and educators but do not replace teacher judgement or make unreviewed official decisions.

## What the school infrastructure looks like

### School discovery and workspace access

- `/schools` lists active, discoverable schools from the API; `/s/[schoolSlug]` is the school-branded workspace chooser.
- `/schools/new` requires a verified Supabase account and persists a school application in PostgreSQL.
- The Platform Console reviews applications, provisions private tenants, records audit events, invites the first administrator, retries failed invitations, and activates schools as public or private.
- Public school discovery returns only active, discoverable tenants. Active private schools remain reachable through their direct portal or invitation link, while school records and workspaces require authenticated membership.
- A school UUID is an internal identifier. A public slug or school code helps find the school but is never a password. Authentication must verify the user's active school membership and role after school selection.
- Workspace choices include school administrator, teacher, student and parent/guardian. Transport access is enabled per school rather than shown as a universal role.
- The Platform Console UI requires Supabase sign-in, and platform data/actions are protected by the API’s active-operator role checks. Super-admin-only endpoints manage operator accounts.
- The initial sign-in flow verifies school membership. Full academic and operational dashboards are subsequent build phases.
- Active school administrators can open `/s/{schoolSlug}/workspace/school-admin/setup` to create campuses, academic years and terms, grades, class arms, subjects, and subject offerings. The `/s/{schoolSlug}/workspace/school-admin/people` workspace supports student enrolments, mid-year class/campus transfers, teacher invitations and assignments, and guardian links. Enrolments and teacher assignments retain ended history instead of deleting prior placements. A teacher has one active home school and may teach across its campuses. Organisation administrators can grant temporary, class-scoped, read-only access to another school in the same organisation; class rosters are off by default and can be enabled per grant. Grants expire and are revoked when the teacher's home membership ends, a school is suspended or moved, or the teacher's organisation access is suspended. Guardians can have permission-scoped links to multiple children across schools; revoking one child link does not affect siblings or other guardians. The family workspace aggregates accepted active links across schools. Platform operators can rename or move a school without changing its stable ID or URL slug; these changes are audited. People and access changes are administrator-only and audited.

The school is the shared source of truth behind each role-based workspace. The core hierarchy is:

`Platform → Organisation / School Group → School → Campus → Academic Year → Term → Section → Grade → Class Arm`

Enrolments connect students to class arms for a specific academic year. Subject offerings connect subjects to classes and terms; teacher assignments and timetables connect staff to those offerings. Lessons, classroom activities, assignments, assessments, attendance and progress records are attached to the appropriate class, term and student. Access is scoped by a person's role and school relationship; families need verified links to each child. Cross-school teacher access is an explicit, expiring organisation-admin grant, not an additional home-school membership.

### Curriculum to teacher-approved lesson

1. A school uploads an approved curriculum or scheme of work (PDF, DOCX, XLSX or manual entry).
2. Background parsing extracts classes, subjects, terms, weeks, topics, subtopics, objectives and assessment guidance. Each extracted item retains its source and curriculum version.
3. Staff review and correct the draft. Only approved curriculum becomes available to teaching and learning tools.
4. A teacher selects a class, subject, week and topic to draft a lesson note with objectives, prior knowledge, explanations, examples, activities, teaching aids, differentiation and assessment.
5. The teacher edits and approves the note before sharing or assigning it. If the underlying curriculum changes, linked lesson resources are flagged for review rather than silently replaced.

The AI should ground its output in the approved curriculum and the selected class context. It drafts and explains; it does not publish teaching material, assign official grades or make permanent judgements about a student on its own.

### Teachers, smart classes and student learning

Teacher profiles, campus membership, subject/class assignments and timetables make up the teaching workspace. A scheduled class session links its teacher, class roster, subject and lesson. During the session, teachers can present resources, run activities, polls, quizzes or assignments, and record attendance. Student submissions and teacher feedback create evidence for topic-level progress and mastery. Recommendations can then suggest practice or a teacher intervention; teachers retain control of official outcomes.

The student workspace builds from that same class and curriculum data: today's lessons, assigned work, guided practice, feedback and a revisable learning plan. The family workspace is a separate, permission-scoped view where a parent or guardian can follow each verified linked child's progress, attendance and school communications.

### Attendance and fees

- **Attendance:** record present, late, absent or excused against a class session; retain who recorded or changed it; and send appropriate updates to verified family contacts. Manual attendance is the simplest first release, with QR or device integrations later.
- **Fees:** create term-based invoices and charges linked to a student and school; let verified parents or guardians pay through an integrated payment provider and view statements and receipts for each linked child; record payment attempts, confirmations, refunds and reconciliation as auditable events. A payment provider handles card or bank details—SmartSchools should not store raw payment credentials. Installments, reminders, family wallets and payroll are later phases.

### Shared technical foundation

The intended backend is a NestJS modular monolith with tenant-aware identity and role permissions. PostgreSQL stores school operations and academic records; pgvector can support curriculum retrieval; private object storage holds source documents and student artifacts; Redis/BullMQ handles parsing, recalculation and notifications. Audit logs capture sensitive record changes, approvals and AI activity. Production also needs managed database, storage, queue and notification services—local Docker Compose is for development only.

## Deployment

The Next.js website and school entry (`apps/web`) are deployed at [smartschool-os-chi.vercel.app](https://smartschool-os-chi.vercel.app). Its Vercel project uses `apps/web` as the Root Directory. Configure its public API and Supabase Auth variables before using onboarding or sign-in.

The web app and Platform Console compare the current Vercel deployment ID with the version loaded in each open tab. They check on startup, when a tab becomes active, and once per minute. After a deployment, users see an update notice and can choose **Update now** to reload; the app never refreshes them automatically. No extra Vercel environment variable is required.

In Supabase Authentication → URL Configuration, keep the Site URL set to the school website origin and add `https://smartschool-os-chi.vercel.app/schools/new*` to Redirect URLs. School representative verification emails return to `/schools/new?email_verified=1`; the confirmation template must preserve Supabase's requested redirect. Add the deployed Platform Console origin to Redirect URLs as well when deploying that app.

The Platform Console (`apps/platform-console`) runs locally at `http://localhost:3002` and is not deployed. Deploy it only after setting its public API/Auth variables and confirming the API’s operator roles, `PLATFORM_CONSOLE_URL`, and CORS configuration.

The NestJS API (`apps/api`) is deployed separately at [smartschools-api.vercel.app](https://smartschools-api.vercel.app), with `apps/api` as its Root Directory and GitHub deployments enabled from `main`. Configure `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `WEB_ORIGIN` in its production environment. Use the Supabase pooler URL for `DATABASE_URL` and a direct or session-pooler URL for `DIRECT_URL`; apply migrations from a trusted environment with `npm run db:deploy --workspace=@smartschools/api`. Do not use the development credentials in `.env.example` in production.

## Suggested delivery order

1. School organisation, campuses, academic years, classes, identity and scoped permissions.
2. Curriculum upload, extraction provenance, versioning and staff approval.
3. Teacher assignments, timetable, lesson drafts and teacher approval.
4. Smart classroom sessions, student activities, assessments and mastery evidence.
5. Verified family links, student/family views and attendance notifications.
6. Fee statements, payment-provider integration and reconciliation.
7. Deeper transport, devices, labs and innovation-space integrations.



## Getting a shareable URL

The approved hosting target is AWS in Cape Town. Once the AWS account, GitHub remote, environment variables, and security review are ready, build the web app for static hosting and publish through private S3 plus CloudFront. The API and PostgreSQL must be deployed separately behind the agreed AWS network boundary before the UI uses real accounts or school data. Do not expose credentials in the web/mobile clients.

The current demo is not connected to authentication, an API, or a database, so a public deployment today would only publish sample data. The first externally accessible environment should be a protected staging environment with tenant enforcement and synthetic fixtures, not production student records.