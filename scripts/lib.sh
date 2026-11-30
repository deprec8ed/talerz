# Shared helpers for Talerz scripts. Source, don't run.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

c_green=$'\e[32m'; c_red=$'\e[31m'; c_dim=$'\e[2m'; c_off=$'\e[0m'
info() { echo "${c_green}▸${c_off} $*"; }
warn() { echo "${c_red}!${c_off} $*" >&2; }
die() { warn "$*"; exit 1; }

need_node() {
  command -v node >/dev/null || die "Node.js 22.9+ is required (https://nodejs.org or 'nvm install 22')."
  local v; v="$(node -p 'process.versions.node')"
  node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=9)?0:1)" \
    || die "Node $v is too old: Talerz needs 22.9+ (built-in SQLite and .env loading)."
}

version() { node -p "require('./package.json').version"; }
