#!/bin/sh
# Render the AdLib (.HSQ) and AdLib Gold (.AGD) tunes to FLAC with AdPlug's
# adplay (Nuked OPL emulator). Needs: brew install adplay ffmpeg
# Usage: tools/render_music.sh <raw_dir> <out_dir>
set -e
RAW=$1; OUT=$2; mkdir -p "$OUT"
for n in ARRAKIS BAGDAD CRYOMUS MORNING SEKENCE SIETCHM WARSONG WATER WORMINTR WORMSUIT; do
  for e in HSQ AGD; do
    t=adlib; [ "$e" = AGD ] && t=agd
    adplay -q -o -e nuked -O disk -d "$OUT/${n}_$t.wav" --16bit --stereo -f 44100 "$RAW/$n.$e" >/dev/null
    ffmpeg -loglevel error -y -i "$OUT/${n}_$t.wav" -c:a flac "$OUT/${n}_$t.flac" && rm "$OUT/${n}_$t.wav"
  done
done
