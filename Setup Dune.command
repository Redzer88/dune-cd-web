#!/bin/sh
# Double-click to install what "Play Dune.command" needs: Python 3, ffmpeg and adplay, with Homebrew. It runs tools/setup.sh.
# The first time, macOS may refuse to open it: right-click it, choose Open, then Open again.
cd "$(dirname "$0")" || exit 1
sh tools/setup.sh "$@"
echo
echo "Press Return to close this window."
read -r _
