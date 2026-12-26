#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 1 || ! $1 =~ ^[0-9a-f]{40}$ ]]; then
  echo "Usage: release.sh <approved-monorepo-sha>" >&2
  exit 2
fi

# Read the entire release before commands can consume stdin over SSH.
release() {
  release_home=/opt/vhouse
  exec 9>"$release_home/release.lock"
  flock -w 60 9 || { echo "Another release holds the production lock." >&2; exit 1; }

  web="$release_home/web"
  compose=(docker compose --parallel 1 --project-name vhouse --project-directory "$web"
    --env-file "$release_home/production.env" -f "$web/compose.fullstack.yaml"
    -f "$web/deploy/compose.production.yaml")

  web_rev=$1
  release="$web_rev"

  verify_main() {
    local repo=$1 revision=$2
    git -C "$repo" fetch -q origin refs/heads/main
    if [[ $(git -C "$repo" rev-parse FETCH_HEAD) != "$revision" ]]; then
      echo "$repo main advanced after approval was requested. Start a new deployment." >&2
      exit 1
    fi
  }

  verify_main "$web" "$web_rev"

  previous=""
  [[ ! -f "$release_home/deployed" ]] || previous=$(<"$release_home/deployed")
  if [[ -f "$release_home/deployed" && $(<"$release_home/deployed") == "$release" ]]; then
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

  git -C "$web" checkout -q --detach "$web_rev"
  VHOUSE_EDGE_CONFIG_HASH=$(cat "$web/deploy/Caddyfile.ip" "$web/deploy/vhouse-routes.caddy" | sha256sum | cut -d " " -f 1)
  export VHOUSE_EDGE_CONFIG_HASH
  # The approved main revision already passed CI, including building/publishing its images.
  # Pull and pin every image before changing any running container.
  source "$web/deploy/release-images.sh"
  override=$(mktemp "$release_home/release-images.XXXXXXXX.yaml")
  trap 'rm -f -- "$override"' EXIT
  prepare_release_images "$release" "$override"
  compose+=(-f "$override")
  "${compose[@]}" config --quiet
  verify_main "$web" "$web_rev"
  # This is an update of an existing production stack, not a database bootstrap.
  if ! "${compose[@]}" exec -T postgres pg_isready -q; then
    echo "Production PostgreSQL is not ready; refusing an unbacked release." >&2
    exit 1
  fi
  umask 077
  install -d -m 0700 "$release_home/backups"
  database_bytes=$("${compose[@]}" exec -T postgres psql -U vhouse -d vhouse -Atqc 'SELECT pg_database_size(current_database())')
  backup_free_kb=$(df -Pk "$release_home/backups" | awk 'END {print $4}')
  if [[ ! $database_bytes =~ ^[0-9]+$ || ! $backup_free_kb =~ ^[0-9]+$ ]] ||
     (( backup_free_kb < (database_bytes + 1023) / 1024 + 1024 * 1024 )); then
    echo "Insufficient backup storage; refusing an unbacked release." >&2
    exit 1
  fi
  backup=$(mktemp "$release_home/backups/pre-release-$(date -u +%Y%m%dT%H%M%S)-XXXXXXXX")
  if ! "${compose[@]}" exec -T postgres pg_dump -U vhouse -Fc vhouse > "$backup" || [[ ! -s $backup ]]; then
    rm -f -- "$backup"
    echo "Database backup failed; leaving the existing services running." >&2
    exit 1
  fi
  verify_main "$web" "$web_rev"
  # Apply and verify migrations while the existing API, web and edge stay up.
  # --exit-code-from implies abort-on-exit; --no-deps confines it to the migrate service.
  "${compose[@]}" up --no-deps --no-build --pull never --exit-code-from migrate migrate
  verify_main "$web" "$web_rev"
  # Start the API first; do not replace the web or edge if it fails health checks.
  "${compose[@]}" up -d --no-deps --no-build --pull never --wait --wait-timeout 180 api
  "${compose[@]}" up -d --no-deps --no-build --pull never --wait --wait-timeout 180 web admin
  "${compose[@]}" up -d --no-deps --no-build --pull never --wait --wait-timeout 180 caddy
  site=$("${compose[@]}" exec -T caddy printenv CADDY_SITE_ADDRESS)
  curl -fsS --max-time 8 --retry 8 --retry-delay 3 --retry-all-errors \
    --resolve "$site:443:127.0.0.1" "https://$site/api/health" >/dev/null
  curl -fsS --max-time 8 --retry 8 --retry-delay 3 --retry-all-errors \
    --resolve "$site:443:127.0.0.1" "https://$site/admin/" >/dev/null
  curl -fsS --max-time 8 --retry 8 --retry-delay 3 --retry-all-errors \
    --resolve "$site:443:127.0.0.1" "https://$site/" >/dev/null
  printf "%s\n" "$release" > "$release_home/deployed.tmp"
  mv "$release_home/deployed.tmp" "$release_home/deployed"
  printf "Deployed %s\n" "$release"

  # The release is live. A problem with its announcement must not fail it.
  range=(-1 "$release")
  if [[ $previous =~ ^[0-9a-f]{40}$ ]] && git -C "$web" cat-file -e "$previous^{commit}" 2>/dev/null; then
    range=("$previous..$release")
  else
    previous=""
  fi
  git -C "$web" log --no-merges --reverse --format='%H%x1f%an%x1f%B%x1e' "${range[@]}" |
    "${compose[@]}" exec -T api node dist/announce-release.js "$release" "$previous" ||
    echo "The release notes could not be queued." >&2
}

release "$@" </dev/null
