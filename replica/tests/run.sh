#!/usr/bin/env bash
# Loads schema.sql into a fresh database on a local Postgres 16+ with
# stand-ins for Supabase, then runs the behaviour tests.
#   PGHOST=... PGPORT=... PGUSER=postgres ./run.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
db="${TEST_DB:-replica_schema_test}"
dropdb --if-exists "$db" >/dev/null
createdb "$db"
psql -X -q -v ON_ERROR_STOP=1 -d "$db" -o /dev/null -f "$here/supabase_stubs.sql"
# pg_cron and pg_net are Supabase extensions; the stubs stand in for them.
grep -vE '^create extension if not exists (pg_cron|pg_net)' "$here/../schema.sql" \
  | psql -X -q -v ON_ERROR_STOP=1 -d "$db" -o /dev/null
psql -X -q -v ON_ERROR_STOP=1 -d "$db" -o /dev/null -f "$here/schema_test.sql"
