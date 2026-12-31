#!/bin/sh
# Builds dist/<uuid>.shell-extension.zip (needs python3 and msgfmt).
set -e
cd "$(dirname "$0")"
uuid=$(python3 -c 'import json; print(json.load(open("src/metadata.json"))["uuid"])')
rm -rf build && mkdir -p build dist
cp -r src/. LICENSE build/
for po in po/*.po; do
    dir=build/locale/$(basename "$po" .po)/LC_MESSAGES
    mkdir -p "$dir"
    msgfmt --check -o "$dir/$uuid.mo" "$po"
done
rm -f "dist/$uuid.shell-extension.zip"
(cd build && python3 -m zipfile -c "../dist/$uuid.shell-extension.zip" ./*)
echo "dist/$uuid.shell-extension.zip"
