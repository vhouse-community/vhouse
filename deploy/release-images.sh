#!/usr/bin/env bash
# Release images are built on CI, never on the production server.
release_registry=ghcr.io/vhouse-community/vhouse
release_services=(migrate api web admin)

prepare_release_images() {
  local revision=$1 override=$2 service tag digest labels docker_root free_kb
  local -a pinned=()
  [[ $revision =~ ^[0-9a-f]{40}$ ]] || return 1
  docker_root=$(docker info --format '{{.DockerRootDir}}') || return 1
  # Leave room for extraction and the existing containers. Never prune on deploy.
  free_kb=$(df -Pk "$docker_root" | awk 'END {print $4}') || return 1
  if [[ ! $free_kb =~ ^[0-9]+$ ]] || (( free_kb < 5 * 1024 * 1024 )); then
    echo "Production needs at least 5 GiB free in Docker storage before pulling release images." >&2
    return 1
  fi
  # The existing database and edge images must be available; don't implicitly upgrade them.
  docker image inspect postgres:16-alpine caddy:2-alpine >/dev/null || return 1
  for service in "${release_services[@]}"; do
    tag="$release_registry:$service-$revision"
    docker pull "$tag" || return 1
    labels=$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}} {{index .Config.Labels "org.opencontainers.image.title"}}' "$tag") || return 1
    if [[ $labels != "$revision vhouse-$service" ]]; then
      echo "Image metadata mismatch for $service; leaving production untouched." >&2
      return 1
    fi
    # Compose uses the pulled content digest instead of a mutable tag.
    digest=$(docker image inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$tag" |
      grep -m1 -E '^ghcr\.io/vhouse-community/vhouse@sha256:[0-9a-f]{64}$') || return 1
    # The anchored digest is validated before it can enter the Compose file.
    [[ $digest =~ ^ghcr\.io/vhouse-community/vhouse@sha256:[0-9a-f]{64}$ ]] || return 1
    pinned+=("  $service:" "    image: $digest")
    free_kb=$(df -Pk "$docker_root" | awk 'END {print $4}') || return 1
    if [[ ! $free_kb =~ ^[0-9]+$ ]] || (( free_kb < 1024 * 1024 )); then
      echo "Docker storage below 1 GiB after pulling $service; stopping before replacement." >&2
      return 1
    fi
  done
  printf '%s\n' 'services:' "${pinned[@]}" > "$override"
}
