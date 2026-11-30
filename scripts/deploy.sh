#!/usr/bin/env bash
# Build and (re)start Talerz with Docker. Run on the server (or WSL to try it).
# Usage: scripts/deploy.sh [git-ref]   e.g. scripts/deploy.sh v0.1.0   (default: latest master)
source "$(dirname "$0")/lib.sh"
command -v docker >/dev/null || die "Docker is required."
[[ -f .env ]] || die "No .env yet. Run scripts/setup.sh first (or cp .env.example .env)."

ref="${1:-master}"
if [[ -d .git ]]; then
  info "Updating code to $ref"
  git fetch --tags origin
  git checkout -q "$ref"
  [[ "$ref" == master ]] && git pull -q --ff-only origin master
fi

mkdir -p data backups
[[ -f data/talerz.db ]] && scripts/backup.sh || true

export TALERZ_VERSION="$(version)"
info "Building talerz:$TALERZ_VERSION"
docker compose up -d --build

port="$(grep -E '^HOST_PORT=' .env | cut -d= -f2)"; port="${port:-8080}"
for _ in {1..20}; do
  if curl -fs "http://127.0.0.1:$port/api/health" >/dev/null; then
    info "Talerz $TALERZ_VERSION is up on port $port"
    exit 0
  fi
  sleep 1
done
die "Health check failed. See: docker compose logs talerz"
