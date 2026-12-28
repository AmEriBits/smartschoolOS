# Lifecycle expansion

## Transfers between SmartSchools organisations

In School administrator → People & class rosters → Student & school transfers, select a student and an active, discoverable SmartSchools school in another organisation. The receiving school selects an active class and accepts or declines. The source school then confirms that the required family release approval has been obtained and completes the transfer.

Completion creates a destination student and enrolment, ends the source enrolments and suspends the source student membership. An existing student login is carried to the destination when present. Guardian links are **not** copied across organisations. The receiving school must arrange guardian onboarding separately.

The source and receiving administrators can download the released snapshot. Academic record JSON includes the available enrolment and attendance history. Attendance can also be exported as CSV. Grades, assessment results and report cards are not available in the current data model. The snapshot is not a certified transcript.

The optional school policy requires an acknowledgement from at least one linked, communication-enabled guardian before release. Acknowledgement records receipt and does not constitute legal consent. The source administrator must separately confirm the required release approval.

## Next-term teaching placements

School administrators can schedule an explicit mapping from an approved temporary placement to a matching future offering. The scheduler creates a pending placement up to seven days before the new term. The receiving school must approve it through the existing placement workflow. Shared placements remain ongoing and do not need this renewal.

The local API checks every minute. The existing Vercel transfer cron also processes renewals. Its configured daily schedule means generation can occur up to a day after the due time.

## Organisation reports

The organisation workspace includes a 90-day lifecycle summary and CSV export. Counts cover school transfers, discipline cases, teaching placements and transfers between organisations.

## Email delivery

The existing Resend configuration uses `RESEND_API_KEY` and `NOTIFICATION_EMAIL_FROM`. A successful send is recorded as accepted by Resend. The scheduled reconciliation checks the provider's latest event for messages sent in the last seven days. Discipline cases show accepted and delivered counts. A delivered event indicates delivery to the recipient mail server, not that a person read the message. Older messages without provider IDs cannot be reconciled.

## Optional browser notifications

Parent users can opt in from the family workspace on a supported browser and HTTPS origin (or localhost). The API requires `WEB_PUSH_PUBLIC_KEY`, `WEB_PUSH_PRIVATE_KEY` and `WEB_PUSH_SUBJECT` for its Web Push provider configuration. Keep the private value on the API only. The browser receives generic family alerts and opens the school directory. Notifications are queued with family updates and retried by the existing scheduled processing. Browser and operating-system support varies. No real push delivery has been verified without configured provider credentials and a subscribed device.

## Deployment and local checks

Apply the new Prisma migrations to the intended database before deploying the API and web app. The root `.env` may point at production, so confirm the target before running migration commands. Do not expose database or provider credentials in client variables.

The integration test configuration uses a disposable local database named `attendance_test` and the `ATTENDANCE_TEST_DATABASE_URL` environment variable. Run migrations against that database first, then run `npx vitest run --config vitest.attendance.config.ts`. Tests create fixture records and should be run against a fresh disposable database.
