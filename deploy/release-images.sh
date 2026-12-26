#!/usr/bin/env bash
# Release images are built on CI, never on the production server.
release_registry=ghcr.io/vhouse-community/vhouse
release_services=(migrate api web admin)

prepare_release_images() {
  local revision=$1 override=$2 service tag digest labels docker_root free_kb host_platform image_platform
  local -a pinned=() pull=(docker)
  if [[ -n ${VHOUSE_RELEASE_DOCKER_CONFIG:-} ]]; then
    pull+=(--config "$VHOUSE_RELEASE_DOCKER_CONFIG")
  fi
  [[ $revision =~ ^[0-9a-f]{40}$ ]] || return 1
  host_platform=$(docker info --format '{{.OSType}}/{{.Architecture}}') || return 1
  if [[ $host_platform != linux/x86_64 && $host_platform != linux/amd64 ]]; then
    echo "Production host is not Linux/amd64; refusing to replace containers." >&2
    return 1
  fi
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
    free_kb=$(df -Pk "$docker_root" | awk 'END {print $4}') || return 1
    if [[ ! $free_kb =~ ^[0-9]+$ ]] || (( free_kb < 5 * 1024 * 1024 )); then
      echo "Docker storage below 5 GiB before pulling $service; aborting safely." >&2
      return 1
    fi
    tag="$release_registry:$service-$revision"
    if ! "${pull[@]}" pull "$tag"; then
      echo "Could not pull $tag from GHCR." >&2
      return 1
    fi
    image_platform=$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$tag") || return 1
    [[ $image_platform == linux/amd64 ]] || { echo "Image architecture mismatch for $service." >&2; return 1; }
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
