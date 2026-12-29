#!/usr/bin/env bash
# Stops the app and frees the memory the models use. Documents and accounts are kept.
set -euo pipefail
cd "$(dirname "$0")"

if ! docker info >/dev/null 2>&1; then
  echo "Docker is not running, so the app is not running either."
elif [ ! -f .env ]; then
  echo "The app has not been started yet, so there is nothing to stop."
  exit 0
else
  docker compose down
fi

# Ollama itself stays open, because other programs may use it.
if command -v ollama >/dev/null && loaded=$(ollama ps 2>/dev/null); then
  for model in $(sed -nE 's/^(SEARCH|WRITER|REVIEWER|READER)_MODEL=//p' .env.example .env 2>/dev/null | sort -u); do
    case "$model" in *:*) ;; *) model="$model:latest" ;; esac
    if awk '{ print $1 }' <<<"$loaded" | grep -qxF "$model"; then ollama stop "$model" >/dev/null 2>&1 || true; fi
  done
fi

echo "Stopped. Your documents are kept. Run ./start.sh to start again."
