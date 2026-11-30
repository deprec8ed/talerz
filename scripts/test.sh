#!/usr/bin/env bash
# What CI runs: API tests + a production build of the web app.
source "$(dirname "$0")/lib.sh"
need_node
info "API tests"
npm test
info "Web build"
npm run build
info "All good"
