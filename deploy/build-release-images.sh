#!/usr/bin/env bash
set -euo pipefail

mode=${1:-check}
[[ $mode == check || $mode == publish ]] || exit 2
revision=$(git rev-parse HEAD)
[[ $revision =~ ^[0-9a-f]{40}$ ]] || exit 2
# Never publish pull request code or a different checkout.
if [[ $mode == publish ]]; then
  [[ ${GITHUB_REPOSITORY:-} == vhouse-community/vhouse &&
     ${GITHUB_EVENT_NAME:-} == push && ${GITHUB_REF:-} == refs/heads/main &&
     ${GITHUB_SHA:-} == "$revision" ]] || exit 2
fi
source deploy/release-images.sh
for service in "${release_services[@]}"; do
  tag="$release_registry:$service-$revision"
  docker build --platform linux/amd64 --target "$service" \
    --label org.opencontainers.image.source=https://github.com/vhouse-community/vhouse \
    --label "org.opencontainers.image.revision=$revision" \
    --label "org.opencontainers.image.title=vhouse-$service" \
    --tag "$tag" --file deploy/Dockerfile .
  [[ $(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}} {{index .Config.Labels "org.opencontainers.image.title"}}' "$tag") == "$revision vhouse-$service" ]]
done
if [[ $mode == publish ]]; then
  for service in "${release_services[@]}"; do
    docker push "$release_registry:$service-$revision"
  done
fi
