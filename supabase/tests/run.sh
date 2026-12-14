#!/bin/sh
# Recreates a scratch database and runs the policy tests.
set -e
DB=together_test
dropdb --if-exists $DB; createdb $DB
psql -q -v ON_ERROR_STOP=1 -d $DB -f "$(dirname "$0")/00_supabase_stub.sql"
psql -q -v ON_ERROR_STOP=1 -d $DB -f "$(dirname "$0")/../migrations/20261213000000_together_schema.sql"
psql -q -v ON_ERROR_STOP=1 -d $DB -f "$(dirname "$0")/../migrations/20261213000100_revoke_trigger_function_execute.sql"
psql -v ON_ERROR_STOP=1 -d $DB -f "$(dirname "$0")/10_policy_tests.sql"
