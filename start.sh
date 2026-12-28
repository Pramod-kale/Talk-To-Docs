#!/usr/bin/env bash
# Starts everything: database, migrations, API and web app.
set -euo pipefail
cd "$(dirname "$0")"

if ! docker info >/dev/null 2>&1; then
  echo "Docker is not running. Start Docker Desktop, then run ./start.sh again." >&2
  exit 1
fi

if [ ! -f .env ]; then
  umask 077
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in
      BETTER_AUTH_SECRET=|POSTGRES_PASSWORD=|APP_USER_PASSWORD=|APP_AUTH_PASSWORD=)
        printf '%s%s\n' "$line" "$(openssl rand -hex 24)" ;;
      *) printf '%s\n' "$line" ;;
    esac
  done < .env.example > .env
  # Node's --env-file does not expand ${...}, so write the final URLs.
  # shellcheck disable=SC1091
  (set -a; . ./.env; set +a
   grep -v '_URL=postgres' .env > .env.tmp
   { echo "DATABASE_ADMIN_URL=$DATABASE_ADMIN_URL"
     echo "DATABASE_URL=$DATABASE_URL"
     echo "AUTH_DATABASE_URL=$AUTH_DATABASE_URL"; } >> .env.tmp
   mv .env.tmp .env)
  echo "Created .env with new random secrets."
fi

docker compose up --build --detach --wait
echo "Ready: $(grep '^APP_URL=' .env | cut -d= -f2-)"
