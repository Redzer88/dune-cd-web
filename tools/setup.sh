#!/bin/sh
# Installs what "Play Dune.command" / tools/launch.py needs on a Mac (Homebrew) or Linux (apt, dnf or pacman):
# Python 3 (needed; on Linux also tkinter, for the file window), ffmpeg (videos, music and HD sprites) and adplay
# (music). Anything already installed is left alone. Run it from "Setup Dune.command" (Mac), or:
#
#     sh tools/setup.sh [--yes]
#
# --yes installs without asking first. On Linux the package manager asks for your password (sudo).

YES=0
[ "$1" = "--yes" ] || [ "$1" = "-y" ] && YES=1

say() { echo "== $*"; }
have() { command -v "$1" >/dev/null 2>&1; }
# A real Python 3. (On a Mac without the developer tools, /usr/bin/python3 only offers to install them.)
have_python() { have python3 && python3 -c 'import sys; sys.exit(sys.version_info[0] != 3)' >/dev/null 2>&1; }
# Only Linux needs tkinter: on a Mac the launcher uses the system's own file window.
NEED_TK=0
[ "$(uname -s)" = Linux ] && NEED_TK=1
have_tk() { [ "$NEED_TK" = 0 ] || { have_python && python3 -c 'import tkinter' >/dev/null 2>&1; }; }

report() {
  if have_python; then say "Python 3: found ($(python3 --version 2>&1))"; else say "Python 3: not found"; fi
  if have_python && ! have_tk; then say "   its file window (tkinter) is missing"; fi
  if have ffmpeg; then say "ffmpeg: found"; else say "ffmpeg: not found (the game would have no videos, music or HD sprites)"; fi
  if have adplay; then say "adplay: found"; else say "adplay: not found (the game would have no music)"; fi
}

confirm() {
  [ "$YES" = 1 ] && return 0
  printf '%s [Y/n] ' "$1"
  read -r answer
  case "$answer" in ""|y|Y|yes|Yes|YES) return 0 ;; *) return 1 ;; esac
}

report

# Package names per system: python, tkinter, ffmpeg, adplay. Empty when the system has no package for it.
case "$(uname -s)" in
  Darwin)
    if ! have brew; then
      say "Homebrew is needed to install these. Install it from https://brew.sh, then run this again."
      exit 1
    fi
    PM="brew"; INSTALL="brew install"
    P_PY="python"; P_TK=""; P_FF="ffmpeg"; P_AD="adplay"
    ;;
  Linux)
    if have apt-get; then
      PM="apt"; INSTALL="sudo apt-get install -y"
      P_PY="python3"; P_TK="python3-tk"; P_FF="ffmpeg"; P_AD="adplay"
    elif have dnf; then
      # Fedora's own ffmpeg is "ffmpeg-free"; adplay is not packaged.
      PM="dnf"; INSTALL="sudo dnf install -y"
      P_PY="python3"; P_TK="python3-tkinter"; P_FF="ffmpeg-free"; P_AD=""
    elif have pacman; then
      # adplay is only in the AUR on Arch.
      PM="pacman"; INSTALL="sudo pacman -S --needed --noconfirm"
      P_PY="python"; P_TK="tk"; P_FF="ffmpeg"; P_AD=""
    else
      say "No apt, dnf or pacman here: install python3 (with tkinter), ffmpeg and adplay with your package manager."
      exit 1
    fi
    ;;
  *)
    say "This script is for macOS and Linux. On Windows, double-click \"Setup Dune.bat\"."
    exit 1
    ;;
esac

PKGS=""
have_python || PKGS="$PKGS $P_PY"
have_tk || PKGS="$PKGS $P_TK"   # (only ever missing on Linux)
have ffmpeg || PKGS="$PKGS $P_FF"
if ! have adplay; then
  if [ -n "$P_AD" ]; then PKGS="$PKGS $P_AD"; else NO_ADPLAY=1; fi
fi
PKGS="${PKGS# }"

if [ -n "$PKGS" ]; then
  if confirm "Install $PKGS with $PM now?"; then
    [ "$PM" = "apt" ] && sudo apt-get update
    # One at a time, so a package this system lacks does not stop the others.
    for p in $PKGS; do
      say "Installing $p..."
      $INSTALL "$p" || say "Could not install $p."
    done
  else
    say "Nothing installed."
    exit 1
  fi
fi

echo
report
if [ -n "$NO_ADPLAY" ]; then
  say "adplay has no $PM package: for the music, build it from https://github.com/adplug/adplay-unix"
  [ "$PM" = "pacman" ] && say "   (or install it from the AUR)"
fi
echo
if have_python; then
  have_tk || say "Without tkinter the launcher asks you to paste the path to DUNE.DAT instead of showing a file window."
  say "Done. Now start the game: double-click \"Play Dune.command\" (Mac), or run: python3 -I tools/launch.py"
  exit 0
fi
say "Python 3 is still missing: install it from https://www.python.org/downloads/ and try again."
exit 1
