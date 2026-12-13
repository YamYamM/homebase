#!/bin/sh
# Builds a store-ready zip (same package works for Chrome Web Store and Firefox AMO).
set -e
cd "$(dirname "$0")/.."
mkdir -p dist
rm -f dist/homebase-extension.zip
zip -r dist/homebase-extension.zip manifest.json homepage.html css js icons -x '*.DS_Store'
echo "Created dist/homebase-extension.zip"
