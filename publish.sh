#!/bin/bash
# Builds the web game + APK and refreshes docs/ (served by GitHub Pages: main branch, /docs folder)
set -e
cd "$(dirname "$0")"
(cd game && ./build.sh)
(cd android && ./build.sh)
rm -rf docs && cp -r game/dist docs
cp QuantumBrawl.apk docs/QuantumBrawl.apk
touch docs/.nojekyll
echo "docs ready: $(du -sh docs | cut -f1)"
