#!/usr/bin/env bash
# Build the x86_64 RPM (Fedora/RHEL) in a container that has the Node version
# from .nvmrc plus rpmbuild. Output: release/<version>/Jumble-linux-x86_64.rpm
#
# DOCKER overrides the container CLI, e.g. DOCKER="sudo docker" or DOCKER=podman.
set -euo pipefail

cd "$(dirname "$0")/.."

DOCKER=${DOCKER:-docker}
IMAGE=jumble-rpm-builder

$DOCKER build -t "$IMAGE" --build-arg NODE_VERSION="$(cat .nvmrc)" - <<'EOF'
ARG NODE_VERSION=24
FROM node:${NODE_VERSION}-bookworm
RUN apt-get update \
  && apt-get install -y --no-install-recommends rpm \
  && rm -rf /var/lib/apt/lists/*
EOF

$DOCKER run --rm \
  --user "$(id -u):$(id -g)" \
  -e HOME=/tmp/home \
  -v "$PWD":/app \
  -w /app \
  "$IMAGE" \
  sh -c 'npm ci && npm run electron:build:linux:rpm -- --publish never'
