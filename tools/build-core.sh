#!/bin/sh
# Rustの判定部分をWebAssemblyにしてweb/logicへ埋め込む。
# sccacheを使い、target-dirは全アプリで共有する。
set -eu
cd "$(dirname "$0")/.."
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$HOME/.cache/cargo-target-shared}"
if command -v sccache >/dev/null; then export RUSTC_WRAPPER=sccache; fi
(cd core && cargo test --release && cargo build --release --target wasm32-unknown-unknown)
wasm="$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/$(sed -n 's/^name = "\(.*\)"/\1/p' core/Cargo.toml | head -1 | tr - _).wasm"
printf "export const B64 = '%s';\n" "$(base64 -w0 "$wasm")" > web/logic/wasm-data.js
