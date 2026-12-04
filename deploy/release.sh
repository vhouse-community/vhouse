#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 2 || ! $1 =~ ^[0-9a-f]{40}$ || ! $2 =~ ^[0-9a-f]{40}$ ]]; then
  echo "Usage: release.sh <approved-web-sha> <approved-api-sha>" >&2
  exit 2
fi

# Read the entire release before commands can consume stdin over SSH.
release() {
  home=/opt/shipir
  exec 9>"$home/release.lock"
  flock -w 60 9 || { echo "Another release holds the production lock." >&2; exit 1; }

  web="$home/web"
  backend="$home/backend"
  export SHIPIR_BACKEND_DIR="$backend"
  compose=(docker compose --parallel 1 --project-name shipir --project-directory "$web"
    --env-file "$home/production.env" -f "$web/compose.fullstack.yaml"
    -f "$web/deploy/compose.production.yaml")

  web_rev=$1
  api_rev=$2
  release="$web_rev $api_rev"

  verify_main() {
    local repo=$1 revision=$2
    git -C "$repo" fetch -q origin refs/heads/main
    if [[ $(git -C "$repo" rev-parse FETCH_HEAD) != "$revision" ]]; then
      echo "$repo main advanced after approval was requested. Start a new deployment." >&2
      exit 1
    fi
  }

  verify_main "$web" "$web_rev"
  verify_main "$backend" "$api_rev"

  if [[ -f "$home/deployed" && $(<"$home/deployed") == "$release" ]]; then
    printf "Already deployed %s\n" "$release"
    exit 0
  fi

  # Server-side edits would abort the checkout, so keep them in a stash for
  # inspection instead of losing them or failing the approved release.
  preserve_local_changes() {
    local repo=$1 revision=$2
    if git -C "$repo" diff --quiet && git -C "$repo" diff --cached --quiet; then
      return 0
    fi
    printf "Stashing local changes in %s before release %s:\n" "$repo" "$revision"
    git -C "$repo" --no-pager diff --stat HEAD
    git -C "$repo" stash push -m "Pre-release local changes $(date -u +%FT%TZ) for $revision"
  }

  preserve_local_changes "$web" "$web_rev"
  preserve_local_changes "$backend" "$api_rev"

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
}

release "$@" </dev/null
