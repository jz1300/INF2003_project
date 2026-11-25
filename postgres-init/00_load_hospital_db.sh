#!/bin/bash
# Runs once, on the first start of the postgres container (empty volume). HTA 1.3 / 1.4.
# Loads every file listed in db/load-order.txt, in that order: the same list `npm run db:reset` uses,
# so Docker and a local PostgreSQL end up with the same database.
# No `set -u`: the postgres entrypoint may *source* this file, and -u would leak into its own code.
set -eo pipefail

PROJECT_DIR="${PROJECT_DIR:-/project}"   # where docker-compose.yml mounts db/ and seed_sql_pg/

run_sql() {
  echo "  -> ${1#"$PROJECT_DIR"/}"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -q -f "$1"
}

echo "[hospital-db] Loading the files in db/load-order.txt"
while IFS= read -r line || [ -n "$line" ]; do
  line="${line%$'\r'}"                      # tolerate a Windows line ending in the list
  line="${line#"${line%%[![:space:]]*}"}"   # trim leading spaces
  [[ -z "$line" || "$line" == \#* ]] && continue
  if [[ "$line" == */\*.sql ]]; then
    for f in "$PROJECT_DIR"/${line}; do      # the glob is sorted, so 01_ .. 15_, 99_ run in order
      run_sql "$f"
    done
  else
    run_sql "$PROJECT_DIR/$line"
  fi
done < "$PROJECT_DIR/db/load-order.txt"

echo "[hospital-db] Done. Patients: $(psql -tA --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -c 'SELECT count(*) FROM patients'), login accounts: $(psql -tA --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -c 'SELECT count(*) FROM app_users')"
