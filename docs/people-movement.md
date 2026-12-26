# People movement

## Student discipline

School administrators can suspend learning access and reinstate a student from the People workspace. The internal reason is retained in the discipline record. The separate notice is displayed in the student workspace. Enrolment history is preserved. Reinstatement requires a reason. A suspended student must be reinstated before an inter-school transfer.

## Temporary teaching placements

Organisation administrators can schedule a teacher for a subject offering at another active school in the same organisation. The placement has a start and end time, and can be cancelled. Teachers can open the destination teaching space during the placement. Existing read-only grants remain separate.

## Transfer email

Accepted transfers queue a notification for the teacher or the student's active guardians. Configure `RESEND_API_KEY` and `NOTIFICATION_EMAIL_FROM` on the API with a sender verified in Resend. Without these values, messages remain queued. A long-running local API retries every minute. On Vercel, the existing invitation-expiry cron also processes the queue daily. Increase the cron frequency if your plan supports it and faster retries are needed. The API attempts delivery after acceptance.

## Database and verification

Apply migrations to the intended database before starting the updated API. The repository's `db:deploy` script loads the root `.env`, which may point at production. Confirm the target first.

```sh
npm run db:deploy --workspace=@smartschools/api
npm run typecheck --workspace=@smartschools/api
npm run typecheck --workspace=@smartschools/web
npm run lint --workspace=@smartschools/web
npm run test:e2e
```

Browser tests use mocked API responses for the discipline interaction. Real database transactions, email delivery and time-bound placements still require integration verification against a configured local database and email provider.

## Family updates

Suspension, reinstatement, class transfers and approved inter-school student transfers create a dated update in the linked child's family workspace. Guardians need an active relationship with school communication enabled. Internal disciplinary reasons and review notes are never included in the family update. The email is a generic prompt to sign in and view the update. Email delivery uses the same Resend configuration and retry process described above. The family workspace includes a refresh action. Push notifications and read receipts are not implemented.

## Discipline cases

The school People workspace records warnings, dated suspensions, expulsion and voluntary withdrawal. Cases retain incident date, category, internal notes, family notice, decision maker and optional review deadline. Suspensions preserve enrolment and stop learning access only during the specified period. A scheduled expiry pass records the end and queues a family update. The API checks the date on each workspace load.

Expulsion and withdrawal end active enrolments and suspend student sign-in. An overturned departure restores the recorded enrolments and prior membership state if the student has no other active enrolment. Guardians with school communication enabled can submit one appeal per decision from the Family Workspace. School administrators review decisions and appeals in case history. Review messages are shared with the family. Email delivery counts appear on the case.

The existing daily Vercel cron processes scheduled endings and email retries. The date-based learning restriction ends at the specified time even if the cron has not run. Apply the discipline cases migration before using this workflow. Real database and provider delivery verification remains necessary.

## Scheduled transfer approvals

The source school or organisation administrator proposes a transfer with a UTC effective date, reason, agreement terms and explicit source acceptance. For students, a proposal is published to active guardians with school communication enabled before the receiving school can approve. If no eligible guardian is linked, the source school must link one and use Notify guardians. Publication is recorded in-app; email delivery is queued and is not a prerequisite for approval.

The receiving school selects the student’s destination class and accepts the agreement. An approved future transfer remains scheduled until its effective date. The source school or organisation can cancel before execution. Historical academic records stay at the source, and active guardian links are carried forward. Changes to agreement terms require cancellation and a new proposal.

The local API checks due transfers every minute. Vercel invokes `/api/internal/cron/transfers/execute` daily at midnight UTC using `CRON_SECRET`. Execution rechecks school and placement availability. Failures remain visible on the transfer and are retried on subsequent runs. Configure the cron and email environment variables on the API deployment. Existing pending requests without agreements must be cancelled and resubmitted.

## Shared teachers and placement approval

Organisation administrators request a temporary placement or an ongoing shared teaching assignment at a destination school. The receiving school reviews the request in its People workspace and records an approval or decline note. An assignment is created only after approval and is available from the start date. Temporary placements end on the specified date. Shared placements continue until cancelled and remain scoped to the selected subject offering.

Existing placements are migrated as approved temporary placements. Organisation administrators can cancel a placement to end access. Teachers retain their home account and can open the receiving school's teaching workspace during an approved placement. The selected offering still belongs to its academic term, so a new offering requires a new placement.

Apply the teacher placement approvals migration before deploying the updated API. Verify the full request, approval, teacher workspace and cancellation flow with local accounts and a local database.

## Family communications

The family workspace includes a paginated inbox of school updates for active, communication-enabled guardian links. Opening a message records a read timestamp. Acknowledging records receipt for that guardian and does not grant consent.

Guardians can appeal general updates from the inbox. School administrators respond in the People workspace. Responses appear in the inbox and queue an email prompt. Formal discipline appeals remain in the child's discipline decisions section and use the discipline review workflow.

Apply the family message receipts migration before deploying the API. Historical updates appear for currently linked guardians with no recorded read or acknowledgement. Email delivery uses the existing provider and retry configuration.

## School People Lifecycle workspace

The school People page groups transfer forms and reviews, teaching assignments and placement reviews, discipline decisions, family communications and recent history under People lifecycle. Switching sections preserves open form state. History combines class transfer records, school transfers, teaching placements and discipline decisions. Use the category filters or refresh to update the view. School history endpoints currently return up to 100 records per category.

## Local functional integration checks

The lifecycle verifier runs against a disposable local Supabase PostgreSQL database named `smartschools_lifecycle_<digits>`. Apply migrations to that database and build the API before running `npm run verify:local-people-lifecycle --workspace=@smartschools/api` with `DATABASE_URL` and `DIRECT_URL` set to its local URL. Local Supabase Auth and Mailpit must be running. The verifier creates temporary accounts and schools and cleans up its records.

The checks exercise discipline review and expiry, family acknowledgements and appeals, shared placement approval and cancellation, scheduled transfer execution and guardian continuation. A real Supabase Auth invitation is delivered to local Mailpit. Family notification emails are checked in the database queue. Delivery through Resend requires separate provider configuration and a permitted recipient.
