#!/usr/bin/env bash
# Master: loudness-normalise the mix to -14 LUFS / -1 dBTP (TikTok / Reels), then a
# two-pass H.264 encode at ~9 Mb/s with the picture from trailer.py.
set -euo pipefail
B="$(cd "$(dirname "$0")/../build" && pwd)"
OUT="$(cd "$(dirname "$0")/.." && pwd)/vyra-trailer.mp4"
M=$(ffmpeg -hide_banner -i "$B/mix.wav" -af loudnorm=I=-14:TP=-1.0:LRA=11:print_format=json -f null - 2>&1 | sed -n '/^{/,/^}/p')
get() { python3 -c "import json,sys; print(json.loads(sys.stdin.read())['$1'])" <<<"$M"; }
AF="loudnorm=I=-14:TP=-1.0:LRA=11:measured_I=$(get input_i):measured_TP=$(get input_tp):measured_LRA=$(get input_lra):measured_thresh=$(get input_thresh):offset=$(get target_offset):linear=true"
ffmpeg -y -v error -i "$B/mix.wav" -af "$AF" -ar 48000 "$B/trailer_audio.wav"
cd "$B"
V=(-c:v libx264 -preset slow -tune film -b:v 9000k -maxrate 14M -bufsize 20M -pix_fmt yuv420p -r 24 -g 48 -profile:v high)
ffmpeg -y -v error -i trailer_v.mp4 "${V[@]}" -pass 1 -an -f mp4 /dev/null
ffmpeg -y -v error -i trailer_v.mp4 -i trailer_audio.wav "${V[@]}" -pass 2 -c:a aac -b:a 256k -ar 48000 -shortest -movflags +faststart "$OUT"
rm -f ffmpeg2pass-0.log ffmpeg2pass-0.log.mbtree
ffmpeg -y -v error -ss 31.8 -i "$OUT" -frames:v 1 -q:v 3 "$(dirname "$OUT")/vyra-trailer-poster.jpg"
echo "master -> $OUT"
