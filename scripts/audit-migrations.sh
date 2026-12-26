#!/usr/bin/env bash
# Checks that every migration in this repository is recorded as applied in the
# shared Supabase project. Read-only: it never applies or repairs anything.
#
# It signs in with the database password (PGPASSWORD) rather than an account-wide
# access token, so replacing or revoking tokens for other projects cannot break it.
set -euo pipefail

project_ref="$(sed -n 's/^project_id = "\(.*\)"/\1/p' supabase/config.toml)"
if [[ -z "$project_ref" ]]; then
  echo "::error::supabase/config.toml has no project_id."
  exit 1
fi
if [[ -z "${PGPASSWORD:-}" ]]; then
  echo "::error::The SUPABASE_DB_PASSWORD secret is not set."
  exit 1
fi

# GitHub runners need the IPv4 session pooler. This host is specific to the project:
# in the Supabase dashboard it is under Connect > Session pooler.
host="aws-0-ap-south-1.pooler.supabase.com"
export PGSSLMODE=require PGCONNECT_TIMEOUT=15 PGOPTIONS="-c default_transaction_read_only=on"
if ! applied="$(psql --no-psqlrc --no-password --host "$host" --port 5432 --username "postgres.$project_ref" --dbname postgres \
  --tuples-only --no-align --command "select version from supabase_migrations.schema_migrations")"; then
  echo "::error::Could not read the migration history. If the log says 'password authentication failed', update the SUPABASE_DB_PASSWORD secret."
  exit 1
fi

missing=0
for file in supabase/migrations/*.sql; do
  name="$(basename "$file" .sql)"
  if ! grep -qxF "${name%%_*}" <<<"$applied"; then
    echo "::error::Migration $name is not applied to the Supabase project. Apply it, then re-run this job."
    missing=1
  fi
done
((missing == 0)) || exit 1

echo "All migrations in this repository are applied."
