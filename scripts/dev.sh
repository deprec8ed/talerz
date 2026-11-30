#!/usr/bin/env bash
# Run the API (auto-restart) and the Vite dev server together.
# Open http://localhost:5173 (from your phone on the same Wi-Fi: http://<pc-ip>:5173).
source "$(dirname "$0")/lib.sh"
need_node
[[ -d node_modules ]] || npm ci
[[ -f .env ]] && set -a && source .env && set +a
export DB_FILE="${DB_FILE:-$ROOT/data/talerz.db}"

npm run dev -w server &
api=$!
trap 'kill $api 2>/dev/null' EXIT INT TERM
npm run dev -w web
