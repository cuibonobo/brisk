#!/bin/bash
# Builds the native test host. RIVE is a rive-runtime checkout already built with:
#   cd $RIVE/renderer && ../build/build_rive.sh ninja release --no_rive_jpeg --no_rive_webp -- rive rive_pls_renderer rive_decoders libpng
# Needs clang, lld, ninja, EGL headers, and python3 with ply.
set -e; : "${RIVE:?set RIVE to your rive-runtime folder}"; cd "$(dirname "$0")"; mkdir -p out; R=$RIVE/renderer
clang++ -O2 -std=c++17 -fno-exceptions -fno-rtti -flto -fuse-ld=lld -ffp-contract=on \
  -DRIVE_DESKTOP_GL -DORE_BACKEND_GL -DRIVE_ORE -DWITH_RIVE_TOOLS -DRIVE_CANVAS -DWITH_RIVE_TEXT -DWITH_RIVE_LAYOUT -DRELEASE -DNDEBUG \
  -I$RIVE/include -I$R/include -I$R/src -I$R/glad -I$R/glad/include brisk_gpu.cpp native.cpp \
  -L$R/out/release -Wl,--start-group -lrive -lrive_pls_renderer -lrive_decoders -l:liblibpng.a -l:libzlib.a -Wl,--end-group -lEGL -lGL -ldl -lpthread -lm -o out/native
