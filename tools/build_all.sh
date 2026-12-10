#!/bin/sh
# Build everything the browser engine needs from YOUR copy of the game, without the server (the build itself is in
# tools/launch.py; `python3 -I tools/launch.py` builds the first time and then plays). Nothing it writes may be
# committed or shared (source_assets/ and web/assets/ are git-ignored).
#
#   DUNE_DIR=/path/to/dune tools/build_all.sh [stage ...]
#
# DUNE_DIR   the folder holding DUNE.DAT and DNCDPRG.EXE (Dune CD, version 3.7)  (or the launcher's saved choice)
# SAVES_DIR  a folder with saves from the original to copy in (optional; DUNE37S0.SAV is only needed without DNCDPRG.EXE)
# DUNE_LST   OpenRakis's DNCDPRG.lst; downloaded from github.com/OpenRakis/Cryogenic when not given
# SRC / WEB  where the intermediate files and the web folder are (default source_assets and web)
# PY         the Python 3 to use (default python3)
#
# Stages (all of them by default, in this order): extract unpack images text rooms video music web
set -e
cd "$(dirname "$0")/.."
PY=${PY:-python3}
set -- --build-only "$@"
[ -n "$SAVES_DIR" ] && set -- --saves "$SAVES_DIR" "$@"
if [ -n "$DUNE_DIR" ]; then
  DAT=$(ls "$DUNE_DIR"/DUNE.DAT "$DUNE_DIR"/dune.dat 2>/dev/null | head -1)
  [ -n "$DAT" ] || { echo "No DUNE.DAT in $DUNE_DIR"; exit 1; }
  set -- --dat "$DAT" "$@"
fi
exec "$PY" -I tools/launch.py "$@"
