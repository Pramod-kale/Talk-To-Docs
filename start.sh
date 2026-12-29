#!/usr/bin/env bash
# Starts everything: local models, database, API, worker and web app.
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

# An older .env can lack a newer setting, so the example fills in.
setting() { awk -v name="$1" 'index($0, name "=") == 1 { print substr($0, length(name) + 2); exit }' .env .env.example; }

# The models run in Ollama on this computer, outside Docker, so that they can use
# its graphics chip. Another address in .env is taken to be looked after already.
ollama_url=$(setting OLLAMA_URL)
if [ "$ollama_url" = "http://host.docker.internal:11434" ]; then
  if ! command -v ollama >/dev/null; then
    echo "This app needs Ollama, which runs the models. It is free: https://ollama.com/download" >&2
    echo "Install and open it, then run ./start.sh again." >&2
    exit 1
  fi
  if ! installed=$(ollama list 2>/dev/null); then
    echo "Ollama is not running. Open it, then run ./start.sh again." >&2
    exit 1
  fi
  # qwen3.5 names this version in its own settings; an older Ollama refuses to download it.
  needed=0.30.0
  version=$(ollama --version 2>/dev/null | sed -nE 's/^ollama version is ([0-9]+\.[0-9]+\.[0-9]+).*/\1/p')
  if [[ "$(setting WRITER_MODEL) $(setting READER_MODEL)" == *qwen3.5* ]] && [ -n "$version" ] &&
    awk -v have="$version" -v need="$needed" 'BEGIN { split(have, h, "."); split(need, n, ".")
      for (i = 1; i <= 3; i++) if (h[i] + 0 != n[i] + 0) exit !(h[i] + 0 < n[i] + 0)
      exit 1 }'; then
    echo "Ollama $version is too old for this app's models, which need $needed or later." >&2
    echo "Update it from https://ollama.com/download, open it, then run ./start.sh again." >&2
    exit 1
  fi
  missing=()
  for name in SEARCH_MODEL WRITER_MODEL REVIEWER_MODEL READER_MODEL; do
    model=$(setting "$name")
    case "$model" in *:*) ;; *) model="$model:latest" ;; esac
    if ! awk '{ print $1 }' <<<"$installed" | grep -qxF "$model" && [[ " ${missing[*]-} " != *" $model "* ]]; then
      missing+=("$model")
    fi
  done
  if [ ${#missing[@]} -gt 0 ]; then
    echo "Downloading the models: ${missing[*]}"
    echo "This happens once. All of the usual ones together are about 13 GB. Press Ctrl+C to stop, and run this again to carry on."
    for model in "${missing[@]}"; do ollama pull "$model"; done
  fi
fi

# The port follows from the address, so only APP_URL has to change.
port=$(setting APP_URL | sed -nE 's#^http://(localhost|127\.0\.0\.1):([0-9]+).*#\2#p')
export WEB_PORT="${port:-3210}"

docker compose up --build --detach --wait

if ! docker compose exec -T worker node -e \
  "fetch(process.env.OLLAMA_URL + '/api/version').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"; then
  echo "Warning: the app can't reach Ollama at $ollama_url, so it can't read documents or answer." >&2
  echo "On Linux, start Ollama with OLLAMA_HOST=0.0.0.0 so that Docker can reach it." >&2
fi
echo "Ready: $(setting APP_URL)"
