#!/bin/sh
# Build everything the browser engine needs from YOUR copy of the game. Nothing it writes may be committed or shared (source_assets/ and web/assets/ are git-ignored).
#
#   DUNE_DIR=/path/to/dune tools/build_all.sh [stage ...]
#
# DUNE_DIR   the folder holding DUNE.DAT and DNCDPRG.EXE (Dune CD, version 3.7)            (required)
# SAVES_DIR  a folder with DUNE37S0.SAV (a new-game save made in DOSBox) and any other saves; they are copied to web/assets/saves
#            (default: source_assets/dosbox/c/DUNECD)
# DUNE_LST   OpenRakis's DNCDPRG.lst (github.com/OpenRakis/Cryogenic, doc/DNCDPRG.lst): only for the room table (stage "rooms")
# SRC / WEB  where the intermediate files and the web folder are (default source_assets and web)
# PY         the Python 3 to use (default python3)
#
# Stages (all of them by default, in this order): extract unpack images text rooms video music web
# Needs: python3, ffmpeg (video, music), node (syntax check in "web"), adplay (music: brew install adplay).
set -e
: "${DUNE_DIR:?set DUNE_DIR to the folder with DUNE.DAT and DNCDPRG.EXE}"
cd "$(dirname "$0")/.."
SRC=${SRC:-source_assets}; WEB=${WEB:-web}; PY=${PY:-python3}
STAGES=${*:-extract unpack images text rooms video music web}
want() { case " $STAGES " in *" $1 "*) return 0;; esac; return 1; }
say() { echo "== $*"; }

want extract && { say "extract DUNE.DAT"; mkdir -p "$SRC"; $PY -I tools/extract_dat.py "$DUNE_DIR/DUNE.DAT" "$SRC/raw"; }
want unpack && { say "decompress the .HSQ files"; $PY -I tools/hsq.py "$SRC/raw" "$SRC/unpacked"; }
want images && { say "sprite sheets to PNG"; $PY -I tools/img.py "$SRC/unpacked" "$SRC/png"; }
want text && { say "text, conditions, dialogue"; mkdir -p "$SRC/text"
  $PY -I tools/text.py "$SRC/unpacked" "$SRC/text"
  $PY -I tools/condit.py "$SRC/unpacked" "$SRC/text/condit.json"
  $PY -I tools/dialogue.py "$SRC/unpacked" "$SRC/text/text_1_en.json" "$SRC/text/dialogue.json"
  $PY -I tools/dialogue_actions.py "$SRC/text" "$SRC/text/dialogue_actions.json"; }
want rooms && { say "room pictures"; $PY -I tools/sal.py "$SRC/raw" "$SRC/unpacked" "$SRC/rooms"
  if [ -n "$DUNE_LST" ]; then $PY -I tools/roomtable.py "$DUNE_LST" "$SRC/text/room_table.json"; else echo "   (no DUNE_LST: room_table.json not made; the game needs it, see the README)"; fi; }
have() { command -v "$1" >/dev/null 2>&1; }
want video && ! have ffmpeg && { echo "== videos skipped: ffmpeg is not installed (the game plays without its videos)"; STAGES=$(echo " $STAGES " | sed 's/ video / /'); }
want music && { have adplay && have ffmpeg || { echo "== music skipped: adplay and ffmpeg are needed (the game plays without music)"; STAGES=$(echo " $STAGES " | sed 's/ music / /'); }; }
want video && { say "videos"; mkdir -p "$SRC/video" "$SRC/mp4"
  for f in "$SRC"/raw/*.HNM; do n=$(basename "$f" .HNM); $PY -I tools/hnm.py "$f" "$SRC/video/$n" - "$SRC/unpacked" >/dev/null; done
  $PY -I tools/make_videos.py "$SRC/video" "$SRC/mp4"; }
want music && { say "music"; $PY -I tools/music.py "$SRC/raw" "$SRC/music"; sh tools/render_music.sh "$SRC/raw" "$SRC/music_wav"; }
want web && { say "browser assets"; if [ -n "$SAVES_DIR" ]; then mkdir -p "$SRC/dosbox/c/DUNECD"; cp "$SAVES_DIR"/*.SAV "$SAVES_DIR"/*.sav "$SRC/dosbox/c/DUNECD/" 2>/dev/null || true; fi
  [ -f "$SRC/dosbox/c/DUNECD/DUNE37S0.SAV" ] || echo "   (no DUNE37S0.SAV: a new game needs it, see the README)"; DUNE_EXE="$DUNE_DIR/DNCDPRG.EXE" $PY -I tools/build_web.py "$SRC" "$WEB"; }
say done
