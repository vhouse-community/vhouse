#!/usr/bin/env bash
# Run only on a disposable CI runner, never against a real deployment.
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true ]] || { echo "CI-only smoke test" >&2; exit 2; }
tmp=$(mktemp -d)
project="release-guard-${GITHUB_RUN_ID:-test}-${GITHUB_RUN_ATTEMPT:-1}"
compose=(docker compose --project-name "$project" -f "$tmp/compose.yaml")
cleanup() {
  "${compose[@]}" down --remove-orphans >/dev/null 2>&1 || true
  rm -rf -- "$tmp"
}
trap cleanup EXIT
cat > "$tmp/compose.yaml" <<'YAML'
services:
  existing:
    image: caddy:2-alpine
    command: ["sh", "-c", "sleep 300"]
  migrate:
    image: caddy:2-alpine
    command: ["sh", "-c", "exit 17"]
YAML
docker pull caddy:2-alpine
"${compose[@]}" up -d --no-deps --no-build --pull never --wait existing
id=$("${compose[@]}" ps -q existing)
[[ -n $id && $(docker inspect --format '{{.State.Running}}' "$id") == true ]]
status=0
"${compose[@]}" up --no-deps --no-build --pull never --exit-code-from migrate migrate || status=$?
[[ $status == 17 ]]
[[ $("${compose[@]}" ps -q existing) == "$id" && $(docker inspect --format '{{.State.Running}}' "$id") == true ]]
echo "Actual Compose migration failure preserved the running service."
