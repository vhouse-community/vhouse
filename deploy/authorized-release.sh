#!/usr/bin/env bash
set -euo pipefail

# Accept one monorepo revision and one registry credential from the deploy job.
if ! read -r -t 10 web_sha extra || [[ ! $web_sha =~ ^[0-9a-f]{40}$ || -n $extra ]]; then
  echo "Expected one approved monorepo commit SHA." >&2
  exit 2
fi

if ! read -r -t 10 registry_user registry_token extra ||
   [[ ! $registry_user =~ ^[a-zA-Z0-9_-]+(\[bot\])?$ || ! $registry_token =~ ^[a-zA-Z0-9_-]+$ || -n $extra ]]; then
  echo "Expected a GitHub Actions credential for GHCR." >&2
  exit 2
fi

web=/opt/vhouse/web
git -C "$web" fetch -q origin refs/heads/main
if [[ $(git -C "$web" rev-parse FETCH_HEAD) != "$web_sha" ]]; then
  echo "Monorepo main advanced. Start a new deployment." >&2
  exit 1
fi
if ! git -C "$web" cat-file -e "$web_sha:deploy/authorized-release.sh"; then
  echo "Monorepo main does not contain the GitHub Actions release gateway yet." >&2
  exit 1
fi

# An explicit auth entry keeps Docker from selecting a persistent credential helper.
umask 077
registry_config=$(mktemp -d /run/vhouse-ghcr.XXXXXXXX)
trap 'rm -rf -- "$registry_config"' EXIT
printf '%s\n' '{"auths":{"ghcr.io":{}}}' > "$registry_config/config.json"
if ! printf '%s\n' "$registry_token" |
  docker --config "$registry_config" login ghcr.io --username "$registry_user" --password-stdin; then
  echo "GHCR login failed. Check the deploy job's package access." >&2
  exit 1
fi
unset registry_token
export VHOUSE_RELEASE_DOCKER_CONFIG="$registry_config"
git -C "$web" show "$web_sha:deploy/release.sh" | bash -s -- "$web_sha"
