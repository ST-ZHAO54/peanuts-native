#!/bin/sh
# build-fork.sh: builds this fork's Peanuts APK with every Switch 1 profile in dm/games, not only the release list in gradle.properties.
# Needs NX_STAGE: the folder made from an official release APK (lib/*.so flat, python/ from assets/pack/python.zip); `build-fork.sh --stage <apk> <folder>` makes it.
# Optional: JAVA_HOME (JDK 17), GRADLE (default: gradle). Output: android/app/out/nxnative-android-peanuts.apk
set -eu
cd "$(git rev-parse --show-toplevel)"
if [ "${1:-}" = "--stage" ]; then
    apk="$2"; dst="$3"
    [ ! -e "$dst" ] || { echo "build-fork: $dst exists, pick a new folder" >&2; exit 1; }
    mkdir -p "$dst/python" "$dst/lib"
    tmp=$(mktemp -d); unzip -q -o "$apk" 'lib/arm64-v8a/*' assets/pack/python.zip -d "$tmp"
    mv "$tmp"/lib/arm64-v8a/* "$dst/lib/"; unzip -q -o "$tmp/assets/pack/python.zip" -d "$dst/python"; rm -rf "$tmp"
    echo "stage ready: $dst"; exit 0
fi
: "${NX_STAGE:?set NX_STAGE to the stage folder (build-fork.sh --stage <release apk> <folder>)}"
# BotW first (the self-test's host), then every profile with the files the build reads
games=$(for d in games/01*/; do g=$(basename "$d"); [ -f "$d/game.tsv" ] && { [ -f "$d/shader_files.tsv" ] || [ -f "kits/tables/$g.tsv" ]; } && grep -q '^build	' "$d/game.tsv" && echo "$g"; done | grep -v '^01007EF00011E000$')
games="01007EF00011E000 $games"
cd app
exec "${GRADLE:-gradle}" --no-daemon -PnxPackStage="$NX_STAGE" -PnxApp=peanuts -PnxGames="$(echo $games | tr ' ' ',')" "${@:-apk}"
