#!/usr/bin/env bash
set -euo pipefail
source deploy/release-images.sh
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
revision=0123456789abcdef0123456789abcdef01234567
hash=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
scenario=success
docker() {
  printf '%s\n' "$*" >> "$tmp/commands"
  if [[ $1 == --config ]]; then
    [[ $2 == "$tmp/registry" && $3 == pull ]] || return 1
    shift 2
  fi
  case "$1 $2" in
    "info --format")
      if [[ $3 == *OSType* ]]; then
        [[ $scenario == wrong-host ]] && printf 'linux/aarch64\n' || printf 'linux/x86_64\n'
      else printf '/tmp\n'; fi;;
    "pull $release_registry:"*)
      [[ $scenario != pull-fails || $2 != *:api-* ]];;
    "image inspect")
      if [[ $3 == postgres:16-alpine ]]; then return 0; fi
      service=${5#*:}; service=${service%%-*}
      if [[ $4 == *Architecture* ]]; then
        [[ $scenario == wrong-image ]] && printf 'linux/arm64\n' || printf 'linux/amd64\n'
      elif [[ $4 == *RepoDigests* ]]; then
        printf '%s@sha256:%s\n' "$release_registry" "$hash"
      elif [[ $scenario == wrong-label && $service == api ]]; then
        printf 'wrong vhouse-api\n'
      else
        printf '%s vhouse-%s\n' "$revision" "$service"
      fi;;
    *) echo "Unexpected Docker call: $*" >&2; return 1;;
  esac
}
df() {
  printf 'Filesystem 1024-blocks Used Available Capacity Mounted on\n'
  if [[ $scenario == low-disk ]]; then
    printf '/dev/test 10000000 9999999 1 100%% /tmp\n'
  else
    printf '/dev/test 20000000 1000000 19000000 5%% /tmp\n'
  fi
}
prepare_release_images "$revision" "$tmp/override.yml"
for service in migrate api web admin; do
  grep -Fx "  $service:" "$tmp/override.yml"
  grep -Fx "pull $release_registry:$service-$revision" "$tmp/commands"
done
[[ $(grep -Fc "image: $release_registry@sha256:$hash" "$tmp/override.yml") == 4 ]]
VHOUSE_RELEASE_DOCKER_CONFIG="$tmp/registry" prepare_release_images "$revision" "$tmp/authenticated.yml"
for service in migrate api web admin; do
  grep -Fqx -- "--config $tmp/registry pull $release_registry:$service-$revision" "$tmp/commands"
done
cmp "$tmp/override.yml" "$tmp/authenticated.yml"

for scenario in low-disk pull-fails wrong-label wrong-host wrong-image; do
  if prepare_release_images "$revision" "$tmp/$scenario.yml"; then
    echo "Expected failure: $scenario" >&2
    exit 1
  fi
  [[ ! -s "$tmp/$scenario.yml" ]]
done
# Regression: release only uses the prepared digests, never builds on the host.
grep -Fq 'up -d --no-deps --no-build --pull never' deploy/release.sh
grep -Fq 'up --no-deps --no-build --pull never --exit-code-from migrate migrate' deploy/release.sh
grep -Fq 'Production PostgreSQL is not ready; refusing an unbacked release.' deploy/release.sh
if grep -Fq 'build migrate api web admin' deploy/release.sh; then
  echo 'Production must not build locally.' >&2
  exit 1
fi
# Stop at the first Git operation to test gateway parsing without touching a host.
(
  git() { return 42; }
  export -f git
  status=0
  printf '%s\n%s\n' "$revision" 'vhouse-actions[bot] ghs_header.payload.signature' |
    bash deploy/authorized-release.sh || status=$?
  [[ $status == 42 ]]
)
printf 'Production release image preflight and failure paths passed.\n'
