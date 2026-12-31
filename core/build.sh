#!/bin/sh
# AITeatro · build.sh · Makes core.wasm from core.c. A finished core.wasm is kept here, so this is needed only after a
# change of core.c. Any clang that knows wasm32 will do:
#   clang --target=wasm32 -O3 -msimd128 -nostdlib -ffreestanding -Wl,--no-entry -o core.wasm core.c
# Apple's clang cannot link it by itself; the linker rust-lld helps (it comes with every installation of Rust), and so
# there are two steps.
set -e
cd "$(dirname "$0")"
LLD=${LLD:-$(ls "$HOME"/.rustup/toolchains/*/lib/rustlib/*/bin/rust-lld "$HOME"/Library/Caches/puccinialin/rustup/toolchains/*/lib/rustlib/*/bin/rust-lld 2>/dev/null | head -1)}
T=$(mktemp -d)
clang --target=wasm32-unknown-unknown -O3 -msimd128 -nostdlib -ffreestanding -Wall -emit-llvm -c core.c -o "$T/core.bc"
"$LLD" -flavor wasm "$T/core.bc" -o core.wasm --no-entry --lto-O3 --strip-all -z stack-size=65536 --initial-memory=1048576
rm -r "$T"
ls -l core.wasm
