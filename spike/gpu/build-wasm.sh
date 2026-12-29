#!/bin/bash
# Builds gpu/brisk_gpu.js, the WebGL2 module with the WebAssembly embedded.
# Not yet run end to end by its author: the workspace it was written in could not download the Emscripten compiler.
# Needs network access to github.com and storage.googleapis.com, plus the tools checked below.
# Safe to rerun after a failure. RIVE=/path reuses an existing rive-runtime checkout.
set -eo pipefail; cd "$(dirname "$0")"; HERE=$PWD; RIVE=${RIVE:-$HERE/rive-runtime}; COMMIT=bf865e6; R=$RIVE/renderer; OUT=$R/out/wasm_release

# Check everything first, so missing pieces are reported together.
missing=()
for t in git python3 make cc ninja; do command -v $t >/dev/null || missing+=("$t"); done
if [ "$(uname)" = Linux ] && command -v cc >/dev/null; then
  echo '#include <uuid/uuid.h>
int main(void){uuid_t u;uuid_generate(u);return 0;}' | cc -x c - -o /dev/null -luuid 2>/dev/null || missing+=("libuuid headers")
fi
command -v python3 >/dev/null && { python3 -c 'import ply' 2>/dev/null || missing+=("python ply module"); }
if [ ${#missing[@]} -gt 0 ]; then
  printf 'Missing:'; printf ' [%s]' "${missing[@]}"; echo
  echo "  Debian, Ubuntu:  sudo apt install git build-essential ninja-build uuid-dev python3-ply"
  echo "  Bluefin, Silverblue:  run gpu/build-in-podman.sh instead"
  echo "  Fedora:          sudo dnf install git gcc gcc-c++ make ninja-build libuuid-devel python3-ply"
  echo "  Arch:            sudo pacman -S --needed git base-devel ninja util-linux-libs python-ply"
  echo "  macOS:           xcode-select --install; brew install ninja; python3 -m pip install ply"
  exit 1
fi

[ -d "$RIVE/.git" ] || git clone https://github.com/rive-app/rive-runtime "$RIVE"
[ "$RIVE" != "$HERE/rive-runtime" ] || git -C "$RIVE" checkout -q $COMMIT
# A compiler download that was cut short would otherwise be mistaken for a finished one.
for d in "$RIVE"/build/dependencies/emsdk_*; do [ ! -d "$d" ] || [ -x "$d/upstream/emscripten/em++" ] || rm -rf "$d"; done

cd "$R"; "$RIVE/build/build_rive.sh" ninja release wasm --no-lto --no_rive_jpeg --no_rive_webp -- \
  rive rive_pls_renderer rive_decoders rive_harfbuzz rive_sheenbidi rive_yoga libpng zlib
ENV=$(find "$RIVE/build" -maxdepth 3 -name emsdk_env.sh | head -1)
[ -n "$ENV" ] || { echo "Could not find the Emscripten that Rive's script installs."; exit 1; }
source "$ENV"; cd "$HERE"
em++ -O3 -std=c++17 -fno-exceptions -fno-rtti -msimd128 -DRIVE_WEBGL -DORE_BACKEND_GL -DRIVE_ORE -DWITH_RIVE_TOOLS -DRIVE_CANVAS \
  -DWITH_RIVE_TEXT -DWITH_RIVE_LAYOUT -DRELEASE -DNDEBUG -DRIVE_DECODERS -DRIVE_KTX2 \
  -I"$RIVE/include" -I"$R/include" -I"$R/src" -I"$R/glad" -I"$R/glad/include" brisk_gpu.cpp \
  -Wl,--start-group "$OUT"/lib{rive,rive_pls_renderer,rive_decoders,rive_harfbuzz,rive_sheenbidi,rive_yoga,libpng,zlib}.a -Wl,--end-group \
  -sMIN_WEBGL_VERSION=2 -sMAX_WEBGL_VERSION=2 -sALLOW_MEMORY_GROWTH=1 -sDYNAMIC_EXECUTION=0 -sSINGLE_FILE=1 -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=web \
  -sEXPORTED_FUNCTIONS=_malloc,_free,_pb_context,_pb_init,_pb_screen,_pb_submit -sEXPORTED_RUNTIME_METHODS=HEAPU32,ccall -o brisk_gpu.js
ls -la brisk_gpu.js
