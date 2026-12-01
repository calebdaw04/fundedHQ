#!/usr/bin/env bash
# Applies the migrations to a throwaway local Postgres database and runs the
# row-level security tests. Needs a local Postgres server (psql on PATH) and a
# role that can create databases. Usage: scripts/test-db.sh [connection flags]
#   e.g. scripts/test-db.sh -h localhost -p 5432 -U postgres
set -euo pipefail
cd "$(dirname "$0")/.."
DB="fundedhq_rls_test_$$"
PSQL=(psql "$@" -v ON_ERROR_STOP=1 -q)
"${PSQL[@]}" -d postgres -c "create database $DB;"
trap '"${PSQL[@]}" -d postgres -c "drop database if exists $DB;" >/dev/null' EXIT
"${PSQL[@]}" -d "$DB" -f supabase/tests/00_supabase_shim.sql
for f in supabase/migrations/*.sql; do "${PSQL[@]}" -d "$DB" -f "$f"; done
"${PSQL[@]}" -d "$DB" -f supabase/seed.sql
# Show each PASS line, the final result, and any error (so a failure can never be hidden).
set +e
OUT=$("${PSQL[@]}" -d "$DB" -f supabase/tests/rls_test.sql 2>&1)
STATUS=$?
set -e
printf '%s\n' "$OUT" | sed -n 's/.*NOTICE:  //p; /PASSED/p; /ERROR/p'
if [ $STATUS -ne 0 ] || ! printf '%s' "$OUT" | grep -q "ALL RLS TESTS PASSED"; then
  echo "RLS TESTS FAILED" >&2
  exit 1
fi
