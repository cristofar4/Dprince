#!/usr/bin/env bash
# Master: loudness-normalise the mix to -14 LUFS / -1 dBTP (TikTok / Reels), then a
# two-pass H.264 encode at ~9 Mb/s: the opening ident followed by the teaser and pitch
# (trailer_v.mp4). The mix already holds the ident's sound in front.
#   IDENT_V  opening picture   (default ../build/ident_v.mp4, from trailer.py ident)
#   MIX      full mix          (default ../build/mix.wav, from score.py)
#   OUT      output file       (default ../vyra-trailer.mp4; the poster is written beside it)
set -euo pipefail
B="$(cd "$(dirname "$0")/../build" && pwd)"
IDENT_V="$(realpath "${IDENT_V:-$B/ident_v.mp4}")"
MIX="$(realpath "${MIX:-$B/mix.wav}")"
OUT="$(realpath -m "${OUT:-$(dirname "$0")/../vyra-trailer.mp4}")"
M=$(ffmpeg -hide_banner -i "$MIX" -af loudnorm=I=-14:TP=-1.0:LRA=11:print_format=json -f null - 2>&1 | sed -n '/^{/,/^}/p')
get() { python3 -c "import json,sys; print(json.loads(sys.stdin.read())['$1'])" <<<"$M"; }
AF="loudnorm=I=-14:TP=-1.0:LRA=11:measured_I=$(get input_i):measured_TP=$(get input_tp):measured_LRA=$(get input_lra):measured_thresh=$(get input_thresh):offset=$(get target_offset):linear=true"
ffmpeg -y -v error -i "$MIX" -af "$AF" -ar 48000 "$B/trailer_audio.wav"
cd "$B"
IDENT=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$IDENT_V")
CAT=(-filter_complex "[0:v][1:v]concat=n=2:v=1:a=0[v]" -map "[v]")
V=(-c:v libx264 -preset slow -tune film -b:v 9000k -maxrate 14M -bufsize 20M -pix_fmt yuv420p -r 24 -g 48 -profile:v high)
ffmpeg -y -v error -i "$IDENT_V" -i trailer_v.mp4 "${CAT[@]}" "${V[@]}" -pass 1 -an -f mp4 /dev/null
ffmpeg -y -v error -i "$IDENT_V" -i trailer_v.mp4 -i trailer_audio.wav "${CAT[@]}" -map 2:a "${V[@]}" -pass 2 \
  -c:a aac -b:a 256k -ar 48000 -shortest -movflags +faststart "$OUT"
rm -f ffmpeg2pass-0.log ffmpeg2pass-0.log.mbtree
ffmpeg -y -v error -ss "$(python3 -c "print(31.8 + $IDENT)")" -i "$OUT" -frames:v 1 -q:v 3 "${OUT%.mp4}-poster.jpg"
echo "master -> $OUT"
