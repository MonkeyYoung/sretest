#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DATE_PREFIX="${APITEST_DEV_DATE:-$(date +%Y%m%d)}"
ENV_FILE="${ROOT_DIR}/.compose-images.env"

cd "${ROOT_DIR}"

if ! [[ "${DATE_PREFIX}" =~ ^[0-9]{8}$ ]]; then
  echo "APITEST_DEV_DATE must be in YYYYMMDD format" >&2
  exit 1
fi

find_next_sequence() {
  local max_seq=0
  local repo tag seq

  while read -r repo tag; do
    if [[ "${repo}" =~ ^apitest-(api|web)$ ]] && [[ "${tag}" =~ ^${DATE_PREFIX}-[0-9]{3}$ ]]; then
      seq="${tag##*-}"
      seq=$((10#${seq}))
      if (( seq > max_seq )); then
        max_seq="${seq}"
      fi
    fi
  done < <(docker image ls --format '{{.Repository}} {{.Tag}}')

  printf "%03d" "$((max_seq + 1))"
}

SEQUENCE="$(find_next_sequence)"
VERSION_TAG="${DATE_PREFIX}-${SEQUENCE}"
API_IMAGE="apitest-api:${VERSION_TAG}"
WEB_IMAGE="apitest-web:${VERSION_TAG}"

echo "Building workspace dist for ${VERSION_TAG}"
npm run build -w @apitest/server
npm run build -w @apitest/web

echo "Building ${API_IMAGE}"
docker build -f packages/server/Dockerfile.offline -t "${API_IMAGE}" .

echo "Building ${WEB_IMAGE}"
docker build -f packages/web/Dockerfile.offline -t "${WEB_IMAGE}" .

printf "APITEST_API_IMAGE=%s\nAPITEST_WEB_IMAGE=%s\n" "${API_IMAGE}" "${WEB_IMAGE}" > "${ENV_FILE}"

echo "Starting compose with ${VERSION_TAG}"
docker compose --env-file "${ENV_FILE}" up -d postgres api web

echo
echo "Release complete"
echo "  API image: ${API_IMAGE}"
echo "  Web image: ${WEB_IMAGE}"
echo "  Env file : ${ENV_FILE}"
echo
echo "Current containers"
docker compose --env-file "${ENV_FILE}" ps
