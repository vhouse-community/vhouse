#!/usr/bin/env bash
set -euo pipefail

home=/opt/shipir
exec 9>"$home/release.lock"
flock -n 9 || exit 0

web="$home/web"
backend="$home/backend"
compose=(docker compose --parallel 1 --project-name shipir --project-directory "$web"
  --env-file "$home/production.env" -f "$web/compose.fullstack.yaml"
  -f "$web/deploy/compose.production.yaml")

git -C "$web" fetch -q origin main
git -C "$backend" fetch -q origin main
web_rev=$(git -C "$web" rev-parse origin/main)
api_rev=$(git -C "$backend" rev-parse origin/main)
release="$web_rev $api_rev"

if [[ -f "$home/deployed" && $(<"$home/deployed") == "$release" ]]; then
  exit 0
fi

ci_passed() {
  curl -fsS --max-time 15 \
    "https://api.github.com/repos/vhouse-community/$1/actions/workflows/ci.yml/runs?head_sha=$2&event=push&status=success&per_page=1" \
    | jq -e --arg sha "$2" 'any(.workflow_runs[]; .head_sha == $sha and .head_branch == "main")' >/dev/null
}

if [[ ${1:-} != --bootstrap ]]; then
  if ! ci_passed vhouse "$web_rev" || ! ci_passed vhouse-backend "$api_rev"; then
    printf "Waiting for CI on %s\n" "$release"
    exit 0
  fi
fi

git -C "$web" checkout -q --detach "$web_rev"
git -C "$backend" checkout -q --detach "$api_rev"
SHIPIR_EDGE_CONFIG_HASH=$(cat "$web/deploy/Caddyfile.ip" "$web/deploy/shipir-routes.caddy" | sha256sum | cut -d " " -f 1)
export SHIPIR_EDGE_CONFIG_HASH
"${compose[@]}" config --quiet
"${compose[@]}" build migrate api web
if "${compose[@]}" exec -T postgres pg_isready -q; then
  umask 077
  install -d -m 0700 "$home/backups"
  backup=$(mktemp "$home/backups/pre-release-$(date -u +%Y%m%dT%H%M%S)-XXXXXXXX")
  if ! "${compose[@]}" exec -T postgres pg_dump -U shipir -Fc shipir > "$backup"; then
    rm -f -- "$backup"
    exit 1
  fi
fi
"${compose[@]}" up -d --wait --wait-timeout 180
site=$("${compose[@]}" exec -T caddy printenv CADDY_SITE_ADDRESS)
curl -fsS --max-time 8 --retry 8 --retry-delay 3 --retry-all-errors \
  --resolve "$site:443:127.0.0.1" "https://$site/api/health" >/dev/null
printf "%s\n" "$release" > "$home/deployed.tmp"
mv "$home/deployed.tmp" "$home/deployed"
printf "Deployed %s\n" "$release"
