#!/bin/bash
# Runs build-wasm.sh inside a container. For Bluefin, Silverblue and other systems where you don't install packages.
# Needs only podman. Writes gpu/brisk_gpu.js, owned by you.
set -eo pipefail; ROOT=$(cd "$(dirname "$0")/.." && pwd); IMAGE=localhost/brisk-build
command -v podman >/dev/null || { echo "podman was not found. Run this on the host, not inside a distrobox or toolbox."; exit 1; }

# The tools go into an image once, so reruns start straight away.
CTX=$(mktemp -d); trap 'rm -rf "$CTX"' EXIT
cat > "$CTX/Containerfile" <<'C'
FROM docker.io/library/ubuntu:24.04
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    build-essential ca-certificates curl file git ninja-build python3 python3-ply unzip uuid-dev xz-utils \
 && rm -rf /var/lib/apt/lists/*
C
podman build -t "$IMAGE" "$CTX"

# Root inside a rootless container is you outside it. label=disable lets it read the folder under SELinux
# without relabelling your files.
podman run --rm --security-opt label=disable -v "$ROOT:/work" -w /work "$IMAGE" bash gpu/build-wasm.sh
echo; echo "Done. Now run:  cd '$ROOT' && python3 -m http.server 8123"; echo "and open http://localhost:8123/"
