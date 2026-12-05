#!/usr/bin/env bash
# Download the Mixkit stock clips the trailer and the site reel are cut from
# (Mixkit free license: https://mixkit.co/license/#videoFree) into build/clips/.
set -euo pipefail
DIR="${VYRA_CLIPS:-$(cd "$(dirname "$0")/.." && pwd)/build/clips}"
mkdir -p "$DIR"
IDS=(40974 40970 40966 40276 40992 40453 51192 50458 50461 50950 50990 42038 52427 64)
for id in "${IDS[@]}"; do
  [ -s "$DIR/$id.mp4" ] && continue
  echo "fetch $id"
  curl -fL --retry 4 -o "$DIR/$id.mp4" "https://assets.mixkit.co/videos/$id/$id-1080.mp4"
done
echo "clips -> $DIR"
