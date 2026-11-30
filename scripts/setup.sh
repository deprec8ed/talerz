#!/usr/bin/env bash
# One-time setup on a fresh clone (WSL, Linux or a VPS).
source "$(dirname "$0")/lib.sh"

need_node
info "Installing dependencies"
npm ci

if [[ ! -f .env ]]; then
  info "Creating .env from .env.example"
  cp .env.example .env
  secret="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
  sed -i "s/^SESSION_SECRET=.*/SESSION_SECRET=${secret}/" .env
  warn "Set APP_PIN in .env before you put Talerz on the internet."
fi

mkdir -p data backups
# The container runs as uid 1000 ('node'); make sure it can write the database.
if [[ "$(id -u)" == 0 ]]; then chown 1000:1000 data; fi

info "Done. Next: ${c_dim}scripts/dev.sh${c_off} to develop, or ${c_dim}scripts/deploy.sh${c_off} to run with Docker."
