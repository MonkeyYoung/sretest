#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "${PROJECT_ROOT}"

DOCKER_PROXY_SOCKET="/mnt/wsl/docker-desktop/shared-sockets/host-services/docker.proxy.sock"

if [[ -z "${DOCKER_HOST:-}" && ! -S /var/run/docker.sock && -S "${DOCKER_PROXY_SOCKET}" ]]; then
  export DOCKER_HOST="unix://${DOCKER_PROXY_SOCKET}"
fi

APITEST_VERSION="${APITEST_VERSION:-$(date +%Y%m%d)-010}"
APITEST_REGISTRY="${APITEST_REGISTRY:-registry-qktest.docker.io/spring-boot}"
APITEST_DOCKER_BUILD_FLAGS="${APITEST_DOCKER_BUILD_FLAGS:---no-cache}"
VITE_API_BASE_URL="${VITE_API_BASE_URL:-/}"
APITEST_PUSH="${APITEST_PUSH:-0}"
API_IMAGE="${APITEST_REGISTRY}/apitest-api:${APITEST_VERSION}"
WEB_IMAGE="${APITEST_REGISTRY}/apitest-web:${APITEST_VERSION}"

echo "Using Docker host: ${DOCKER_HOST:-unix:///var/run/docker.sock}"
docker version >/dev/null

echo "Building workspace dist for ${APITEST_VERSION}"
npm run build -w @apitest/server
VITE_API_BASE_URL="${VITE_API_BASE_URL}" npm run build -w @apitest/web

echo "Building ${API_IMAGE}"
docker build \
  ${APITEST_DOCKER_BUILD_FLAGS} \
  -f packages/server/Dockerfile.offline \
  -t "${API_IMAGE}" \
  .

echo "Building ${WEB_IMAGE}"
docker build \
  ${APITEST_DOCKER_BUILD_FLAGS} \
  -f packages/web/Dockerfile.offline \
  -t "${WEB_IMAGE}" \
  .

if [[ "${APITEST_PUSH}" == "1" ]]; then
  echo "Pushing ${API_IMAGE}"
  docker push "${API_IMAGE}"

  echo "Pushing ${WEB_IMAGE}"
  docker push "${WEB_IMAGE}"
fi

echo "Done"
echo "  API image: ${API_IMAGE}"
echo "  Web image: ${WEB_IMAGE}"
echo "  VITE_API_BASE_URL: ${VITE_API_BASE_URL}"
echo "  Push enabled: ${APITEST_PUSH}"
