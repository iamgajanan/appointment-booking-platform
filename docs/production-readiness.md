# Production Readiness Runbook

## Current evaluation scope

The project is currently being evaluated locally and through CI. Production hosting, production environment variables, live cron scheduling, and live deployment verification are intentionally postponed until the release stage.

The following have been reported as completed and should be retained as release evidence:

- Core booking and appointment management flows
- Mobile UI review
- Accessibility review
- Cross-business authorization tests
- Unauthenticated API tests
- Invalid/manipulated ID tests
- Supabase RLS verification
- Final cron authentication test
- Notification delivery and duplicate-prevention tests
- CI build, lint, regression, accessibility, production-readiness, and migration checks

## Environment variables — release stage

Configure production values in the hosting provider's encrypted environment settings, never in source control. Required values should be verified only when preparing production:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` where server-side operations require it
- `RESEND_API_KEY`
- `EVOLUTION_API_URL`, `EVOLUTION_API_KEY` (the global key, secret) and `WHATSAPP_WEBHOOK_URL`: only needed for WhatsApp booking
- `SMS_GATE_USERNAME` and `SMS_GATE_PASSWORD` (secret): only needed for texts, at most 90 a day to customers
- `ADMIN_ALERT_PHONE`: gets a text for each website enquiry
- `RESEND_FROM_EMAIL`
- `CRON_SECRET`
- `NEXT_PUBLIC_SENTRY_DSN` for error reporting (optional)
- `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` for rate limits shared across instances (recommended)

Public browser variables may use the `NEXT_PUBLIC_` prefix. Service credentials, Resend credentials, database credentials, and cron secrets must remain server-side or in CI secrets.

## API and logging

Return structured JSON errors without exposing tokens, passwords, provider responses containing secrets, SQL details, or internal stack traces. Review logs before release and use request identifiers when troubleshooting production failures.

## Cron

A database job (`appointment-reminders` in pg_cron) runs every five minutes. When a reminder is due, it calls the endpoint through pg_net with a secret that the database generated and keeps in Supabase Vault. There is nothing to configure. The production address is in the `call_due_appointment_reminders` function: **if the domain changes, add a migration that updates it.**

`.github/workflows/appointment-reminders.yml` stays as a backup. GitHub runs it 3 to 10 hours apart. It needs `CRON_SECRET` in Vercel and GitHub, and the `APP_URL` Actions variable.

Running both is safe: a claim in `notification_logs` stops a reminder being sent twice. The endpoint rejects missing or invalid authorization.

To check the job, run this in the Supabase SQL editor:

```sql
select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;
select status_code, error_msg, created from net._http_response order by created desc limit 5;
```

## Migration

Every schema change must be committed as a timestamped Supabase migration. The linked Supabase project is shared with other applications and contains migration history that is not owned by this repository. CI therefore runs `scripts/audit-migrations.sh`, a read-only check that every file in `supabase/migrations` is recorded as applied. It uses the `SUPABASE_DB_PASSWORD` secret, not an access token. Apply a migration before merging it, or the check fails on `main`. CI does not run `supabase migration repair` or `supabase db push`.

Do not apply migrations from this repository directly to the shared project. Apply schema changes through the canonical shared migration process after reviewing all applications that use the database. A dedicated Supabase project for Appointment Booking would allow this repository to own and deploy its migration history independently.

## Backup, rollback, and recovery

Use the companion runbook: [`backup-rollback-recovery.md`](./backup-rollback-recovery.md).

Before a risky production change:

- [ ] Confirm CI and migration checks are green.
- [ ] Record the deployed commit SHA.
- [ ] Confirm a previous successful deployment is available.
- [ ] Confirm an available database backup or recovery point.
- [ ] Review the migration and forward-fix/rollback strategy.

For application-only regressions, roll back to the previous deployment while preserving database state. For database problems, prefer a reviewed forward-fix migration. Do not manually delete production migration history.

## Release verification checklist

Complete these only when preparing the production release:

- [ ] Verify production environment variables in the hosting provider.
- [ ] Verify the production Supabase project and applied migrations.
- [ ] Verify the Resend sender identity and delivery.
- [ ] Verify cron scheduling and secret configuration.
- [ ] Verify production authentication and redirect URLs.
- [ ] Verify public booking and availability using the production URL.
- [ ] Verify dashboard and API behavior in the deployed environment.
- [ ] Review deployment and runtime logs.
- [ ] Confirm backup and rollback procedures are available.
- [ ] Confirm the final CI workflow run is successful.

## Related documentation

- [`release-readiness.md`](./release-readiness.md)
- [`backup-rollback-recovery.md`](./backup-rollback-recovery.md)
