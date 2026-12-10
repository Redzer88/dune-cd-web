#!/bin/sh
# Double-click to build (the first time) and play Dune in your browser. It runs tools/launch.py.
# The first time, macOS may refuse to open it: right-click it, choose Open, then Open again.
cd "$(dirname "$0")" || exit 1
if command -v python3 >/dev/null 2>&1; then
  python3 -I tools/launch.py "$@"
else
  echo "Python 3 is needed. Install it from https://www.python.org/downloads/ (or: brew install python), then try again."
fi
echo
echo "Press Return to close this window."
read -r _
