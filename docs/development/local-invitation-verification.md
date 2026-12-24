# Local invitation verification

Invitation workflows can be checked without production data, a connected school administrator, or sending email to a real person. The checks use a disposable PostgreSQL database, local Supabase Auth, and Mailpit (a local inbox).

## Start the local dependencies

Start the app's PostgreSQL and Redis containers, then start local Supabase Auth and Mailpit:

```sh
npm run infra:up
supabase start
```

`supabase start` prints development-only credentials. The delivery test reads them directly from `supabase status`; do not copy them into the production environment.

Create a dedicated test database inside the app's local Postgres container once, then apply the checked-in migrations:

```sh
docker exec infra-postgres-1 createdb -U smartschools smartschools_invitation_test
env DATABASE_URL='postgresql://smartschools:smartschools@localhost:55432/smartschools_invitation_test' \
  DIRECT_URL='postgresql://smartschools:smartschools@localhost:55432/smartschools_invitation_test' \
  npm run db:deploy --workspace=@smartschools/api
```

If the test database already exists, skip `createdb` and run the migration command again. These commands explicitly target localhost and `smartschools_invitation_test`; never replace them with production URLs.

## Run the checks

Build the API, then verify an actual school staff invitation through the school people service, local Supabase Auth, and Mailpit:

```sh
npm run build --workspace=@smartschools/api
env DATABASE_URL='postgresql://smartschools:smartschools@localhost:55432/smartschools_invitation_test' \
  DIRECT_URL='postgresql://smartschools:smartschools@localhost:55432/smartschools_invitation_test' \
  npm run verify:local-invitation-delivery --workspace=@smartschools/api
```

That check confirms that the API stores the invitation as `SENT`, local Auth hands the email to Mailpit, and the message contains the expected school teacher-portal callback. It removes the temporary Auth user and school records afterward. No external email is sent.

Run the lifecycle and tenant-boundary checks:

```sh
env DATABASE_URL='postgresql://smartschools:smartschools@localhost:55432/smartschools_invitation_test' \
  DIRECT_URL='postgresql://smartschools:smartschools@localhost:55432/smartschools_invitation_test' \
  SUPABASE_SERVICE_ROLE_KEY='' SUPABASE_SECRET_KEY='' \
  npm run verify:invitation-workflows --workspace=@smartschools/api
```

Run the full school onboarding path, including application submission, approval/provisioning, the real local administrator invitation, invitation acceptance, activation, and directory visibility:

```sh
env DATABASE_URL='postgresql://smartschools:smartschools@localhost:55432/smartschools_invitation_test' \
  DIRECT_URL='postgresql://smartschools:smartschools@localhost:55432/smartschools_invitation_test' \
  npm run verify:local-school-onboarding --workspace=@smartschools/api
```

This check uses a fake invitation provider and confirms verified acceptance, immediate expiry handling, revocation, provider-failure recording, and that one school's user cannot read people or accept/revoke another school's invitation. Fixtures are removed at the end.

Open `http://127.0.0.1:54324` to inspect locally caught email. Open `http://127.0.0.1:54323` for local Supabase Studio. The local Supabase database is separate from the app database on port `55432`.

## What these checks cover

- Local Auth invitation handoff and callback URL.
- Membership and invitation state transitions on acceptance, expiry, revocation, and provider failure.
- School-scoped service authorization for people access and invitation actions.

The API's cron route is separately protected by `CRON_SECRET`; the scheduler marks expired invitations daily in Vercel Hobby. Acceptance rejects an expired invitation immediately even if scheduled cleanup has not run yet. Broader route-guard coverage for every module remains a separate security-hardening task.
