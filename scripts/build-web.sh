#!/bin/sh
# Builds the drawn site (native/web) into site/wasm. The output is committed: Cloudflare Pages serves site/ as it is.
# Needs: rustup target wasm32-unknown-unknown, and wasm-bindgen-cli at the version native/web/Cargo.toml pins.
set -e
cd "$(dirname "$0")/../native/web"
cargo build --release --target wasm32-unknown-unknown
wasm-bindgen --target web --no-typescript --remove-name-section --remove-producers-section --out-dir ../../site/wasm --out-name site target/wasm32-unknown-unknown/release/suite_site.wasm
# stamps the new build into the pages
node ../../scripts/make-pages.mjs
