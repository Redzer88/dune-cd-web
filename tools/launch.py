#!/usr/bin/env python3
"""Dune CD in the browser: one command to build from YOUR copy of the game and play.

    python3 -I tools/launch.py              (Windows: py -I tools\\launch.py)

It starts a local server and opens the launcher page in your browser. There you choose your DUNE.DAT (Dune CD,
version 3.7); the launcher fetches OpenRakis's listing of the game's program (for the room table), builds the files
the browser needs, and shows its progress; then Play opens the game. Nothing it writes may be committed or shared: source_assets/ and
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
import queue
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
CONFIG = os.environ.get("DUNE_LAUNCHER_CONFIG") or os.path.join(ROOT, "launcher.json")   # (the environment variable: another settings file, for testing)
STAGES = ["extract", "unpack", "images", "text", "rooms", "video", "music", "web", "hd"]
# what each stage is called on the launcher page
STAGE_NAMES = {"listing": "Fetch the room table listing", "extract": "Open DUNE.DAT", "unpack": "Decompress the game files", "images": "Pictures",
               "text": "Text and dialogue", "rooms": "Rooms", "video": "Videos", "music": "Music", "web": "Prepare the game", "hd": "HD sprites"}
# The disassembly by the OpenRakis project (github.com/OpenRakis/Cryogenic, Apache License 2.0); the room table is
# read from its data-segment lines (tools/roomtable.py).
LST_URL = "https://raw.githubusercontent.com/OpenRakis/Cryogenic/main/doc/DNCDPRG.lst"
TUNES = ["ARRAKIS", "BAGDAD", "CRYOMUS", "MORNING", "SEKENCE", "SIETCHM", "WARSONG", "WATER", "WORMINTR", "WORMSUIT"]


# the build's progress, read by the launcher page (/launcher/api/state)
PROGRESS = {"running": False, "stage": None, "stages": [], "done": [], "skipped": {}, "log": [], "error": None, "finished": False}


def log(line):
    PROGRESS["log"].append(line.rstrip())
    del PROGRESS["log"][:-300]


def say(msg):
    print("== " + msg, flush=True)
    log(msg)


def tool(name, *args, quiet=False, env=None):
    """Run one of the decoders in tools/ with this same Python; its output goes to the terminal and the launcher page."""
    p = subprocess.Popen([sys.executable, "-I", os.path.join(TOOLS, name), *map(str, args)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                         text=True, env=env, bufsize=1)
    for line in p.stdout:
        if not quiet:
            print(line, end="", flush=True)
        log(line)
    if p.wait():
        raise subprocess.CalledProcessError(p.returncode, name)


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

# macOS: the system's own file panel (NSOpenPanel), from JavaScript for Automation. Tk's window put a Python icon in the Dock and often
# opened behind the browser; AppleScript's "choose file" needed "activate", which took about 2 s. This comes to the front at once, as an
# accessory (no Dock icon). The title and the kind come in as arguments, so nothing is pasted into the script.
MAC_PANEL = """function run(argv) {
  ObjC.import("AppKit");
  var a = $.NSApplication.sharedApplication;
  a.setActivationPolicy($.NSApplicationActivationPolicyAccessory);
  a.activateIgnoringOtherApps(true);
  var p = $.NSOpenPanel.openPanel, dir = argv[1] === "dir";
  p.setMessage(argv[0]); p.setCanChooseFiles(!dir); p.setCanChooseDirectories(dir); p.setAllowsMultipleSelection(false);
  return p.runModal == $.NSModalResponseOK ? p.URL.path.js : "";
}"""


def ask_file_mac(title, kind):
    """The macOS file panel; cancel gives None."""
    r = subprocess.run(["osascript", "-l", "JavaScript", "-e", MAC_PANEL, title, kind], capture_output=True, text=True)
    p = r.stdout.strip()
    return p if r.returncode == 0 and p else None


def ask_file_windows(title, kind):
    """Windows: the system's own file window, through PowerShell (Windows Forms), owned by an always-on-top form so it opens in front of
    the browser. Cancel gives "" (None here); a failure to run gives False, and Tk is tried instead."""
    t = title.replace("'", "''")
    if kind == "dir":
        ps = ("Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; "
              f"$d.Description = '{t}'; ")
        get = "$d.SelectedPath"
    else:
        ps = ("Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.OpenFileDialog; "
              f"$d.Title = '{t}'; $d.Filter = 'DUNE.DAT|DUNE.DAT;dune.dat|All files|*.*'; ")
        get = "$d.FileName"
    ps += ("$o = New-Object System.Windows.Forms.Form -Property @{TopMost = $true; ShowInTaskbar = $false}; "
           f"if ($d.ShowDialog($o) -eq [System.Windows.Forms.DialogResult]::OK) {{ [Console]::Out.Write({get}) }}")
    exe = shutil.which("powershell") or shutil.which("pwsh")
    if not exe:
        return False
    try:
        r = subprocess.run([exe, "-NoProfile", "-STA", "-NonInteractive", "-Command", ps], capture_output=True, text=True,
                           creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    except OSError:
        return False
    if r.returncode != 0:
        return False
    return r.stdout.strip() or None


def ask_file(title, kind):
    """A normal file window: the system's own on macOS and Windows, Tk's elsewhere when tkinter is there, otherwise a typed path."""
    if sys.platform == "darwin" and shutil.which("osascript"):
        return ask_file_mac(title, kind)
    if sys.platform == "win32":
        p = ask_file_windows(title, kind)
        if p is not False:
            return p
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
        PROGRESS["skipped"]["video"] = "ffmpeg is not installed: the game plays without its videos"
        stages = [s for s in stages if s != "video"]
    if "music" in stages and not (have("ffmpeg") and have("adplay")):
        say("music skipped: adplay and ffmpeg are needed (the game plays without music)")
        PROGRESS["skipped"]["music"] = "adplay and ffmpeg are needed: the game plays without music"
        stages = [s for s in stages if s != "music"]
    if "hd" in stages and not have("ffmpeg"):
        PROGRESS["skipped"]["hd"] = "ffmpeg is not installed: the original pixels are used"
        stages = [s for s in stages if s != "hd"]
    PROGRESS["stages"] = list(stages)

    def stage(name):
        if PROGRESS["stage"]:
            PROGRESS["done"].append(PROGRESS["stage"])
        PROGRESS["stage"] = name

    if "extract" in stages:
        stage("extract")
        say("extract DUNE.DAT")
        tool("extract_dat.py", dat, raw)
    if "unpack" in stages:
        stage("unpack")
        say("decompress the .HSQ files")
        tool("hsq.py", raw, unpacked)
    if "images" in stages:
        stage("images")
        say("sprite sheets to PNG")
        tool("img.py", unpacked, os.path.join(SRC, "png"))
    if "text" in stages:
        stage("text")
        say("text, conditions, dialogue")
        t = os.path.join(SRC, "text")
        os.makedirs(t, exist_ok=True)
        tool("text.py", unpacked, t)
        tool("condit.py", unpacked, os.path.join(t, "condit.json"))
        tool("dialogue.py", unpacked, os.path.join(t, "text_1_en.json"), os.path.join(t, "dialogue.json"))
        tool("dialogue_actions.py", t, os.path.join(t, "dialogue_actions.json"))
    if "rooms" in stages:
        stage("rooms")
        say("room pictures")
        tool("sal.py", raw, unpacked, os.path.join(SRC, "rooms"))
        if lst:
            tool("roomtable.py", lst, os.path.join(SRC, "text", "room_table.json"))
        else:
            print("   (no DNCDPRG.lst: room_table.json not made; the game needs it)")
    if "video" in stages:
        stage("video")
        say("videos")
        v, mp4 = os.path.join(SRC, "video"), os.path.join(SRC, "mp4")
        os.makedirs(v, exist_ok=True)
        os.makedirs(mp4, exist_ok=True)
        for f in sorted(os.listdir(raw)):
            if f.upper().endswith(".HNM"):
                tool("hnm.py", os.path.join(raw, f), os.path.join(v, f[:-4]), "-", unpacked, quiet=True)
        tool("make_videos.py", v, mp4)
    if "music" in stages:
        stage("music")
        say("music")
        tool("music.py", raw, os.path.join(SRC, "music"))
        render_music(raw, os.path.join(SRC, "music_wav"))
    if "web" in stages:
        stage("web")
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
        tool("build_web.py", SRC, WEB, env=env)
    if "hd" in stages:
        stage("hd")
        say("HD sprites (hqx, from your own files)")
        tool("build_hd.py")
    if PROGRESS["stage"]:
        PROGRESS["done"].append(PROGRESS["stage"])
    PROGRESS["stage"] = None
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


# ---- the launcher page (web/launcher.html) ----

DIALOGS = queue.Queue()   # the file windows must open on the main thread (macOS): the server's threads queue them here


def ask_main(title, kind):
    done, box = threading.Event(), {}
    DIALOGS.put((title, kind, box, done))
    done.wait()
    return box.get("path")


def dat_info(dat):
    """What the launcher page says about the chosen DUNE.DAT: found, the CD version's size, DNCDPRG.EXE and DUNE37S0.SAV beside it."""
    if not dat or not os.path.isfile(dat):
        return {"found": False}
    d = os.path.dirname(dat)
    return {"found": True, "path": dat, "cd": os.path.getsize(dat) >= 10_000_000, "exe": bool(find_ci(d, "DNCDPRG.EXE")), "s0": bool(find_ci(d, "DUNE37S0.SAV"))}


def find_dats(budget=4.0):
    """Look for DUNE.DAT (the CD version's size) where it usually is: mounted CDs and disk images (/Volumes on macOS, the drive letters on
    Windows) and the usual folders a few levels down. Stops after `budget` seconds."""
    import time
    t0, found, home = time.time(), [], os.path.expanduser("~")
    roots = []   # (folder, depth)
    if sys.platform == "darwin" and os.path.isdir("/Volumes"):
        roots += [(os.path.join("/Volumes", v), 3) for v in sorted(os.listdir("/Volumes"))]
    if os.name == "nt":
        import string
        roots += [(f"{c}:\\", 2) for c in string.ascii_uppercase if os.path.isdir(f"{c}:\\")]
        roots += [(p, 4) for p in (r"C:\DOSBox", r"C:\DUNE", r"C:\GAMES", r"C:\Program Files (x86)\GOG Galaxy\Games")]
    roots += [(os.path.join(home, d), 4) for d in ("Downloads", "Desktop", "Documents", "Games", "dosbox", "DOSBox", "DUNE", "dune")]
    seen = set()
    for top, depth in roots:
        if not os.path.isdir(top):
            continue
        base = top.rstrip(os.sep).count(os.sep)
        for dirpath, dirs, files in os.walk(top):
            if time.time() - t0 > budget:
                return found
            if dirpath.count(os.sep) - base >= depth:
                dirs[:] = []
            dirs[:] = [d for d in dirs if not d.startswith(".") and d not in ("node_modules", "Library", "System", "Windows", "$Recycle.Bin")]
            for f in files:
                if f.lower() == "dune.dat":
                    p = os.path.realpath(os.path.join(dirpath, f))
                    try:
                        if p not in seen and os.path.getsize(p) >= 10_000_000:
                            seen.add(p)
                            found.append(p)
                    except OSError:
                        pass
    return found


def hd_built():
    d = os.path.join(WEB, "assets", "img", "hd")
    return os.path.isdir(d) and any(n.startswith("IDAH_") for n in os.listdir(d))


def state(cfg):
    return {"dat": dat_info(cfg.get("dat")), "built": built(), "hd": hd_built(), "tools": {"ffmpeg": have("ffmpeg"), "adplay": have("adplay")},
            "progress": PROGRESS, "stageNames": STAGE_NAMES}


def start_build(cfg, stages):
    """The whole build in a thread, for the launcher page; the page polls /launcher/api/state for its progress."""
    if PROGRESS["running"]:
        return
    PROGRESS.update(running=True, stage=None, stages=[], done=[], skipped={}, log=[], error=None, finished=False)

    def run():
        try:
            dat = cfg["dat"]
            d = os.path.dirname(dat)
            saves = cfg.get("saves") or (d if find_ci(d, "DUNE37S0.SAV") else None)
            lst = None
            if "rooms" in stages:
                PROGRESS["stage"] = "listing"
                lst = get_listing(cfg)
                PROGRESS["done"].append("listing")
                PROGRESS["stage"] = None
            save_config(cfg)
            build(dat, saves, lst, stages)
        except SystemExit as e:
            PROGRESS["error"] = str(e)
        except Exception as e:
            PROGRESS["error"] = f"{type(e).__name__}: {e}"
        finally:
            PROGRESS["running"] = False
            PROGRESS["finished"] = True

    threading.Thread(target=run, daemon=True).start()


def handler(cfg):
    sys.path.insert(0, TOOLS)
    import serve_web
    serve_web.WEB = WEB

    class H(serve_web.Handler):
        def _json(self, obj, code=200):
            b = json.dumps(obj).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(b)))
            self.end_headers()
            self.wfile.write(b)

        def do_GET(self):
            if self.path in ("/", "/launcher", "/launcher/"):
                self.send_response(302)
                self.send_header("Location", "/launcher.html")
                self.end_headers()
                return
            if self.path.startswith("/launcher/api/state"):
                return self._json(state(cfg))
            if self.path.startswith("/launcher/api/find"):   # look for DUNE.DAT; with exactly one found and none chosen yet, it is taken
                found = find_dats()
                if len(found) == 1 and not dat_info(cfg.get("dat")).get("found"):
                    cfg["dat"] = found[0]
                    save_config(cfg)
                return self._json(dict(state(cfg), found=found))
            return super().do_GET()

        def do_POST(self):
            # only the launcher page itself: it sends this header, which other sites' pages cannot send to 127.0.0.1 without a preflight we never answer
            if self.headers.get("X-Dune-Launcher") != "1":
                return self._json({"error": "forbidden"}, 403)
            n = int(self.headers.get("Content-Length") or 0)
            body = json.loads(self.rfile.read(n) or b"{}")
            if self.path == "/launcher/api/pick":
                p = ask_main("Choose your DUNE.DAT (Dune CD, version 3.7)", "file")
                if p and os.path.isfile(p):
                    cfg["dat"] = os.path.abspath(p)
                    save_config(cfg)
                return self._json(state(cfg))
            if self.path == "/launcher/api/use":   # one of the DUNE.DAT files the search found
                p = body.get("path")
                if p and os.path.isfile(p) and os.path.basename(p).lower() == "dune.dat":
                    cfg["dat"] = os.path.abspath(p)
                    save_config(cfg)
                return self._json(state(cfg))
            if self.path == "/launcher/api/build":
                if not dat_info(cfg.get("dat")).get("found"):
                    return self._json({"error": "Choose your DUNE.DAT first."}, 400)
                st = [x for x in body.get("stages") or STAGES if x in STAGES]
                start_build(cfg, st)
                return self._json(state(cfg))
            return self._json({"error": "unknown"}, 404)

    return H


def serve(cfg, port, open_browser):
    from http.server import ThreadingHTTPServer
    url = f"http://127.0.0.1:{port}/launcher.html"
    try:
        httpd = ThreadingHTTPServer(("127.0.0.1", port), handler(cfg))
    except OSError:
        say(f"Port {port} is in use: the launcher is probably running already.")
        if open_browser:
            webbrowser.open(url)
        print(f"   Open {url} (or run again with --port N to use another port).")
        return
    say(f"The launcher is at {url}")
    print("   Keep this window open while you play; press Ctrl+C here to stop.")
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    if open_browser:
        threading.Timer(0.5, webbrowser.open, [url]).start()
    try:
        while True:   # the main thread opens the file windows the page asks for
            try:
                title, kind, box, done = DIALOGS.get(timeout=0.3)
            except queue.Empty:
                continue
            try:
                box["path"] = ask_file(title, kind)
            finally:
                done.set()
    except KeyboardInterrupt:
        print()
        httpd.shutdown()
        say("stopped")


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
    if opts["dat"]:
        cfg["dat"] = os.path.abspath(opts["dat"])
    if "--build-only" in flags:   # the command line build, as before (tools/build_all.sh)
        dat = choose_dat(cfg, opts["dat"])
        saves = find_new_game_save(cfg, opts["saves"], os.path.dirname(dat))
        lst = get_listing(cfg) if not stages or "rooms" in stages else None
        save_config(cfg)
        build(dat, saves, lst, stages or STAGES)
        return
    serve(cfg, int(opts["port"]), "--no-browser" not in flags)


if __name__ == "__main__":
    main(sys.argv[1:])
