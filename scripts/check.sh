#!/usr/bin/env bash
# The same as ci.yml, on this computer. It must be green before opening or updating a pull request.
# It needs Docker for the FTP servers of the engine tests, and leaves them as it found them.
cd "$(dirname "$0")/.." || exit 1
logs=$(mktemp -d); bad=0
servers="docker compose -f crates/engine/tests/servers/compose.yaml"
step() { local name=$1; shift; if "$@" >"$logs/$name" 2>&1; then echo "ok    $name"; else echo "FAIL  $name"; tail -40 "$logs/$name"; return 1; fi; }
front() { step install pnpm install --frozen-lockfile && step typecheck pnpm typecheck && step unit pnpm --filter @stowbay/desktop test && step vite pnpm --filter @stowbay/desktop build:vite; }

running=$($servers ps -q 2>/dev/null)
front & front=$!
step servers $servers up -d --build --wait & up=$!
wait $front || bad=1
wait $up || bad=1
# After the interface: Tauri embeds what it builds.
step fmt cargo fmt --all --check || bad=1
step clippy cargo clippy --workspace --all-targets --locked -- -D warnings || bad=1
step tests cargo test --workspace --locked -- --include-ignored || bad=1
[ -n "$running" ] || $servers down >/dev/null 2>&1
[ $bad = 0 ] && echo "ALL GREEN" || echo "DO NOT OPEN THE PULL REQUEST"
exit $bad
