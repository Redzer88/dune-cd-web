#!/usr/bin/env python3
"""Dune CD in the browser: one command to build from YOUR copy of the game and play.

    python3 -I tools/launch.py              (Windows: py -I tools\\launch.py)

The first time it asks where your DUNE.DAT is (Dune CD, version 3.7), fetches OpenRakis's listing of the game's
program (for the room table), builds the files the browser needs, then starts a local server and opens the game.
After that it goes straight to the game. Nothing it writes may be committed or shared: source_assets/ and
web/assets/ are git-ignored, and so is launcher.json, where your choices are kept.

Options:
    --dat PATH        use this DUNE.DAT (skips the file window)
    --saves DIR       a folder with your saves from the original, to copy in (optional)
    --rebuild         build again even if a build is there
    --build-only      build and stop (no server); names after it pick stages:
                      extract unpack images text rooms video music web
    --port N          the server's port (default 8801)
    --no-browser      do not open the browser

Needs Python 3 only. ffmpeg (videos, music) and adplay (music) are used when they are installed; without them the
game builds and plays without videos or music.
"""
import json
import os
import shutil
import subprocess
import sys
import threading
import urllib.request
import webbrowser

TOOLS = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(TOOLS)
SRC = os.environ.get("SRC") or os.path.join(ROOT, "source_assets")
WEB = os.environ.get("WEB") or os.path.join(ROOT, "web")
CONFIG = os.path.join(ROOT, "launcher.json")
STAGES = ["extract", "unpack", "images", "text", "rooms", "video", "music", "web"]
# The disassembly by the OpenRakis project (github.com/OpenRakis/Cryogenic, Apache License 2.0); the room table is
# read from its data-segment lines (tools/roomtable.py).
LST_URL = "https://raw.githubusercontent.com/OpenRakis/Cryogenic/main/doc/DNCDPRG.lst"
TUNES = ["ARRAKIS", "BAGDAD", "CRYOMUS", "MORNING", "SEKENCE", "SIETCHM", "WARSONG", "WATER", "WORMINTR", "WORMSUIT"]


def say(msg):
    print("== " + msg, flush=True)


def tool(name, *args, quiet=False):
    """Run one of the decoders in tools/ with this same Python."""
    out = subprocess.DEVNULL if quiet else None
    subprocess.run([sys.executable, "-I", os.path.join(TOOLS, name), *map(str, args)], check=True, stdout=out)


def have(prog):
    return shutil.which(prog) is not None


def find_ci(folder, name):
    """The file `name` in `folder`, whatever its case (CD copies are often all lower case)."""
    if not folder or not os.path.isdir(folder):
        return None
    for f in os.listdir(folder):
        if f.lower() == name.lower():
            return os.path.join(folder, f)
    return None


# ---- choosing the files ----

def ask_file(title, kind):
    """A normal file window when tkinter is there, otherwise a typed path."""
    try:
        import tkinter
        from tkinter import filedialog
        root = tkinter.Tk()
        root.withdraw()
        root.attributes("-topmost", True)
        if kind == "dir":
            p = filedialog.askdirectory(title=title)
        else:
            p = filedialog.askopenfilename(title=title, filetypes=[("DUNE.DAT", "DUNE.DAT dune.dat"), ("All files", "*")])
        root.destroy()
        return p or None
    except Exception:
        try:
            p = input(title + " (type the path, or press Enter to skip): ").strip().strip('"')
        except EOFError:
            return None
        return p or None


def load_config():
    try:
        with open(CONFIG) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def save_config(cfg):
    with open(CONFIG, "w") as f:
        json.dump(cfg, f, indent=1)


def choose_dat(cfg, given):
    dat = given or cfg.get("dat")
    while not (dat and os.path.isfile(dat)):
        if dat:
            print(f"   {dat} was not found.")
        say("Where is your DUNE.DAT? (Dune CD, version 3.7: on the CD or in the folder where the game is installed)")
        dat = ask_file("Choose your DUNE.DAT (Dune CD, version 3.7)", "file")
        if not dat:
            sys.exit("No DUNE.DAT chosen. The game cannot be built without your own copy of it.")
    if os.path.getsize(dat) < 10_000_000:
        print(f"   Warning: {dat} is smaller than the CD version's DUNE.DAT; this port is for Dune CD 3.7.")
    cfg["dat"] = os.path.abspath(dat)
    return cfg["dat"]


def find_new_game_save(cfg, given, dune_dir):
    """The saves from the original to copy (optional). A new game is made from DNCDPRG.EXE as the original makes it at boot (core.js newGame);
    only without the EXE does it need DUNE37S0.SAV, the save the original writes at every start."""
    saved = os.path.join(SRC, "dosbox", "c", "DUNECD")
    for d in [given, cfg.get("saves"), dune_dir, saved]:
        if find_ci(d, "DUNE37S0.SAV"):
            if d != saved:
                cfg["saves"] = os.path.abspath(d)
            return cfg.get("saves")
    if given and os.path.isdir(given):
        cfg["saves"] = os.path.abspath(given)
    if find_ci(dune_dir, "DNCDPRG.EXE"):
        return cfg.get("saves")
    say("DNCDPRG.EXE is not next to DUNE.DAT, and DUNE37S0.SAV was not found.")
    print("   A new game is made from DNCDPRG.EXE (it is on the CD, next to DUNE.DAT); put it there and run again with --rebuild.")
    print("   Or give DUNE37S0.SAV, the save the original writes when it starts:")
    print("   run the original once under DOSBox; it writes DUNE37S0.SAV in its folder as it starts.")
    d = ask_file("Choose the folder with your DUNE37S0.SAV (Cancel to go on without it)", "dir")
    if d and find_ci(d, "DUNE37S0.SAV"):
        cfg["saves"] = os.path.abspath(d)
    elif d:
        print(f"   No DUNE37S0.SAV in {d}; going on without it.")
    return cfg.get("saves")


def get_listing(cfg):
    lst = os.environ.get("DUNE_LST") or cfg.get("lst") or os.path.join(SRC, "DNCDPRG.lst")
    if os.path.isfile(lst):
        return lst
    say("Fetching DNCDPRG.lst, the OpenRakis project's disassembly of the game's program (Apache License 2.0)")
    print("   from " + LST_URL)
    os.makedirs(os.path.dirname(lst), exist_ok=True)
    try:
        with urllib.request.urlopen(LST_URL, timeout=60) as r, open(lst + ".part", "wb") as f:
            shutil.copyfileobj(r, f)
        os.replace(lst + ".part", lst)
    except OSError as e:
        sys.exit(f"Could not download the listing ({e}).\nDownload {LST_URL} yourself and run again with "
                 f"DUNE_LST set to its path.")
    return lst


# ---- the build (the stages of the former tools/build_all.sh) ----

def build(dat, saves, lst, stages):
    raw, unpacked = os.path.join(SRC, "raw"), os.path.join(SRC, "unpacked")
    dune_dir = os.path.dirname(dat)
    os.makedirs(SRC, exist_ok=True)
    if "video" in stages and not have("ffmpeg"):
        say("videos skipped: ffmpeg is not installed (the game plays without its videos)")
        stages = [s for s in stages if s != "video"]
    if "music" in stages and not (have("ffmpeg") and have("adplay")):
        say("music skipped: adplay and ffmpeg are needed (the game plays without music)")
        stages = [s for s in stages if s != "music"]

    if "extract" in stages:
        say("extract DUNE.DAT")
        tool("extract_dat.py", dat, raw)
    if "unpack" in stages:
        say("decompress the .HSQ files")
        tool("hsq.py", raw, unpacked)
    if "images" in stages:
        say("sprite sheets to PNG")
        tool("img.py", unpacked, os.path.join(SRC, "png"))
    if "text" in stages:
        say("text, conditions, dialogue")
        t = os.path.join(SRC, "text")
        os.makedirs(t, exist_ok=True)
        tool("text.py", unpacked, t)
        tool("condit.py", unpacked, os.path.join(t, "condit.json"))
        tool("dialogue.py", unpacked, os.path.join(t, "text_1_en.json"), os.path.join(t, "dialogue.json"))
        tool("dialogue_actions.py", t, os.path.join(t, "dialogue_actions.json"))
    if "rooms" in stages:
        say("room pictures")
        tool("sal.py", raw, unpacked, os.path.join(SRC, "rooms"))
        if lst:
            tool("roomtable.py", lst, os.path.join(SRC, "text", "room_table.json"))
        else:
            print("   (no DNCDPRG.lst: room_table.json not made; the game needs it)")
    if "video" in stages:
        say("videos")
        v, mp4 = os.path.join(SRC, "video"), os.path.join(SRC, "mp4")
        os.makedirs(v, exist_ok=True)
        os.makedirs(mp4, exist_ok=True)
        for f in sorted(os.listdir(raw)):
            if f.upper().endswith(".HNM"):
                tool("hnm.py", os.path.join(raw, f), os.path.join(v, f[:-4]), "-", unpacked, quiet=True)
        tool("make_videos.py", v, mp4)
    if "music" in stages:
        say("music")
        tool("music.py", raw, os.path.join(SRC, "music"))
        render_music(raw, os.path.join(SRC, "music_wav"))
    if "web" in stages:
        say("browser assets")
        dest = os.path.join(SRC, "dosbox", "c", "DUNECD")
        if saves and os.path.isdir(saves):
            os.makedirs(dest, exist_ok=True)
            for f in os.listdir(saves):
                if f.upper().endswith(".SAV"):
                    shutil.copy2(os.path.join(saves, f), os.path.join(dest, f.upper()))
        exe = find_ci(dune_dir, "DNCDPRG.EXE")
        if not exe:
            print("   (no DNCDPRG.EXE next to DUNE.DAT: the cutscene scripts and the new game are not made from it)")
            if not find_ci(dest, "DUNE37S0.SAV"):
                print("   (and no DUNE37S0.SAV: New game will not work; see the README)")
        env = dict(os.environ, DUNE_EXE=exe or "")
        subprocess.run([sys.executable, "-I", os.path.join(TOOLS, "build_web.py"), SRC, WEB], check=True, env=env)
    say("build done")


def render_music(raw, out):
    """The AdLib (.HSQ) and AdLib Gold (.AGD) tunes to FLAC with AdPlug's adplay (Nuked OPL emulator)."""
    os.makedirs(out, exist_ok=True)
    for n in TUNES:
        for ext, kind in (("HSQ", "adlib"), ("AGD", "agd")):
            src = find_ci(raw, f"{n}.{ext}")
            if not src:
                continue
            wav, flac = os.path.join(out, f"{n}_{kind}.wav"), os.path.join(out, f"{n}_{kind}.flac")
            subprocess.run(["adplay", "-q", "-o", "-e", "nuked", "-O", "disk", "-d", wav, "--16bit", "--stereo",
                            "-f", "44100", src], check=True, stdout=subprocess.DEVNULL)
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", wav, "-c:a", "flac", flac], check=True)
            os.remove(wav)


def built():
    return os.path.isfile(os.path.join(WEB, "assets", "manifest.json")) and \
        os.path.isfile(os.path.join(WEB, "assets", "text", "room_table.json"))


# ---- play ----

def serve(port, open_browser):
    sys.path.insert(0, TOOLS)
    from http.server import ThreadingHTTPServer
    import serve_web
    serve_web.WEB = WEB
    url = f"http://127.0.0.1:{port}/game.html"
    try:
        httpd = ThreadingHTTPServer(("127.0.0.1", port), serve_web.Handler)
    except OSError:
        say(f"Port {port} is in use: the game's server is probably running already.")
        if open_browser:
            webbrowser.open(url)
        print(f"   Open {url} (or run again with --port N to use another port).")
        return
    say(f"Dune is at {url}")
    print("   Keep this window open while you play; press Ctrl+C here to stop the server.")
    if open_browser:
        threading.Timer(0.5, webbrowser.open, [url]).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print()
        say("server stopped")


def main(argv):
    opts = {"dat": None, "saves": None, "port": 8801}
    flags, stages = set(), []
    it = iter(argv)
    for a in it:
        if a in ("--dat", "--saves", "--port"):
            opts[a[2:]] = next(it, None)
        elif a in ("--rebuild", "--build-only", "--no-browser"):
            flags.add(a)
        elif a in ("-h", "--help"):
            print(__doc__)
            return
        elif a in STAGES:
            stages.append(a)
        else:
            sys.exit(f"Unknown option {a!r}; see --help")
    os.chdir(ROOT)
    cfg = load_config()
    if "--build-only" in flags or "--rebuild" in flags or not built():
        dat = choose_dat(cfg, opts["dat"])
        saves = find_new_game_save(cfg, opts["saves"], os.path.dirname(dat))
        lst = get_listing(cfg) if not stages or "rooms" in stages else None
        save_config(cfg)
        build(dat, saves, lst, stages or STAGES)
    if "--build-only" not in flags:
        serve(int(opts["port"]), "--no-browser" not in flags)


if __name__ == "__main__":
    main(sys.argv[1:])
