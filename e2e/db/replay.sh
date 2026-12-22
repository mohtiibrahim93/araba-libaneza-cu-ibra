#!/usr/bin/env bash
# Replays supabase/migrations/ on an empty database, in name order, and stops
# at the first one that fails, naming it and printing Postgres' error.
#
#   e2e/db/replay.sh <postgres connection url>
#
# Order: e2e/db/platform-baseline.sql (objects the hosted project got from the
# platform, not from a migration), then each migration, each preceded by
# e2e/db/before/<same file name> when one exists (rows a data migration
# expects to find; the live database had them already). Every file runs in one
# transaction with ON_ERROR_STOP. Used by .github/workflows/e2e-payments.yml on
# the throwaway local stack only. Finally e2e/db/after-replay.sql removes the
# scheduled jobs (they would call the live site) and switches off groups the
# data migrations brought along.
set -euo pipefail
DB_URL="${1:?usage: replay.sh <postgres url>}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
HERE="$ROOT/e2e/db"
MIGRATIONS="${MIGRATIONS_DIR:-$ROOT/supabase/migrations}"

run() {
  local file="$1" label="$2" out
  if ! out=$(psql "$DB_URL" -q -X -v ON_ERROR_STOP=1 --single-transaction -f "$file" 2>&1); then
    echo "MIGRATION REPLAY FAILED at $label"
    echo "$out" | grep -E "ERROR|DETAIL|HINT|CONTEXT|LINE" | head -20
    exit 1
  fi
}

run "$HERE/platform-baseline.sql" "e2e/db/platform-baseline.sql"
total=$(ls "$MIGRATIONS"/*.sql | wc -l | tr -d ' ')
n=0
for f in $(ls "$MIGRATIONS"/*.sql | sort); do
  name="$(basename "$f")"
  if [ -f "$HERE/before/$name" ]; then run "$HERE/before/$name" "e2e/db/before/$name"; fi
  run "$f" "supabase/migrations/$name"
  n=$((n + 1))
done
echo "Migration replay OK: $n of $total migrations applied from scratch."
run "$HERE/after-replay.sql" "e2e/db/after-replay.sql"
echo "CI-only clean-up applied (cron jobs removed, pre-existing groups switched off)."
