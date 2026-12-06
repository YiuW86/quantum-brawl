#!/bin/bash
# Bundles the game into dist/ (single classic script so it works from file:// inside the Android WebView)
set -e
cd "$(dirname "$0")"
rm -rf dist && mkdir -p dist/fonts
npx esbuild src/main.js --bundle --minify --format=iife --target=es2020 --outfile=dist/game.js --log-level=warning
cp index.html style.css dist/
cp node_modules/@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff2 dist/fonts/lilita.woff2
cp node_modules/@fontsource/nunito/files/nunito-latin-800-normal.woff2 dist/fonts/nunito-800.woff2
cp node_modules/@fontsource/nunito/files/nunito-latin-900-normal.woff2 dist/fonts/nunito-900.woff2
echo "built: $(du -sh dist | cut -f1)"
cp node_modules/@fontsource/permanent-marker/files/permanent-marker-latin-400-normal.woff2 dist/fonts/marker.woff2
cp -r photos dist/
npx esbuild src/pad.js --bundle --minify --format=iife --target=es2020 --outfile=dist/pad.js --log-level=warning
cp pad.html pad.css dist/
echo "pad: $(du -h dist/pad.js | cut -f1)"
