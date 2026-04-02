#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
KEEP_COUNT="${1:-${APITEST_DEV_KEEP_COUNT:-5}}"

cd "${ROOT_DIR}"

if ! [[ "${KEEP_COUNT}" =~ ^[0-9]+$ ]] || (( KEEP_COUNT < 1 )); then
  echo "KEEP_COUNT must be a positive integer" >&2
  exit 1
fi

declare -A KEEP_MAP=()

while read -r image; do
  if [[ -n "${image}" ]]; then
    KEEP_MAP["${image}"]=1
  fi
done < <(docker inspect -f '{{.Config.Image}}' apitest-api apitest-web 2>/dev/null || true)

for repo in apitest-api apitest-web; do
  mapfile -t tags < <(
    docker image ls --format '{{.Repository}} {{.Tag}}' |
      awk -v repo="${repo}" '$1 == repo && $2 ~ /^[0-9]{8}-[0-9]{3}$/ { print $2 }' |
      sort -r
  )

  for ((i = 0; i < ${#tags[@]} && i < KEEP_COUNT; i += 1)); do
    KEEP_MAP["${repo}:${tags[i]}"]=1
  done
done

removed_any=0

while read -r repo tag; do
  image_ref="${repo}:${tag}"
  if [[ -z "${repo}" || -z "${tag}" ]]; then
    continue
  fi

  if [[ -n "${KEEP_MAP[${image_ref}]:-}" ]]; then
    continue
  fi

  echo "Removing ${image_ref}"
  docker image rm "${image_ref}"
  removed_any=1
done < <(
  docker image ls --format '{{.Repository}} {{.Tag}}' |
    awk '$1 ~ /^apitest-(api|web)$/ && $2 ~ /^[0-9]{8}-[0-9]{3}$/ { print $1, $2 }'
)

if (( removed_any == 0 )); then
  echo "No old development images to remove"
fi

docker image prune -f >/dev/null
