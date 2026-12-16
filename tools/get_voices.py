"""Downloads Naweerah's voice lines and prepares them for the website.

    .venv\\Scripts\\python.exe tools\\get_voices.py          (needs ffmpeg)

The voice is a real recorded actress from the free voice site Suparando. Its terms allow
editing and use inside an app, but not sharing the clips by themselves, so the files are
left out of Git and fetched with this script. See web/sounds/CREDITS.md.
"""
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "web/sounds/voice"
HOST = "https://blog-imgs-%d.fc2.com/s/p/a/spaluna/%s.mp3"
LINES = {                                                # what she says
    "boot": (117, "syozyo3-ohayougozaimasu"),            # ohayou gozaimasu
    "happy": (117, "syozyo3-uresiina"),                  # ureshii na
    "dry": (117, "syozyo8-mouugokenaiya"),               # mou ugokenai ya...
    "wet": (117, "syozyo8-furafura"),                    # fura fura~...
    "watering": (117, "syozyo8-imatasukerukarane"),      # ima tasukeru kara ne
    "cooldown": (117, "syozyo8-mattetene"),              # mattete ne!
    "hot": (117, "syozyo8-tyottoyabaikaom"),             # chotto yabai kamo
    "cold": (117, "syozyo8-tyottokituiya"),              # chotto kitsui ya
    "dark": (117, "syozyo8-atoonegaine"),                # ato onegai ne...
    "error": (117, "syozyo8-mazuiyo"),                   # mazui yo~
    "offline": (119, "syozyo13-maigonanonya"),           # maigo nano nya?
    "stop": (116, "syozyo3-ryokaidesu"),                 # ryoukai desu
    "wink": (117, "syozyo8-ganbarone"),                  # ganbarou ne
    "pat1": (117, "syozyo8-arigatone"),                  # arigato ne
    "pat2": (117, "syozyo8-gohoubininadenade"),          # gohoubi ni nadenade shite kureru?
    "refuse": (117, "syozyo8-gomen"),                    # gomen
}


def ffmpeg(*args):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-y", *map(str, args)], capture_output=True, text=True, errors="ignore")
    if r.returncode:
        sys.exit(f"ffmpeg failed: {r.stderr[-400:]}")
    return r.stderr


def level(path, kind):
    return float(re.search(rf"{kind}_volume: (-?[\d.]+)", ffmpeg("-i", path, "-af", "volumedetect", "-f", "null", "-"))[1])


def prepare(src, dst):
    """Cut the silence, then bring every line to the same loudness. The originals differ by 30 dB."""
    quiet = level(src, "max") - 38
    edge = f"silenceremove=start_periods=1:start_threshold={quiet}dB:start_silence=0.03"
    with tempfile.TemporaryDirectory() as tmp:
        cut = Path(tmp) / "cut.wav"
        ffmpeg("-i", src, "-af", f"highpass=f=110,{edge},areverse,{edge.replace('0.03', '0.12')},areverse", "-ac", 1, "-ar", 44100, cut)
        gain = -19 - level(cut, "mean")
        ffmpeg("-i", cut, "-af", f"volume={gain}dB,alimiter=limit=0.84:level=false,afade=t=in:d=0.008", "-b:a", "128k", dst)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for name, (server, file) in LINES.items():
            if (OUT / f"{name}.mp3").exists():
                continue
            raw = Path(tmp) / f"{name}.mp3"
            # curl comes with Windows; the site does not answer Python's own downloader
            if subprocess.run(["curl", "-sfL", "-m", "40", "-o", str(raw), HOST % (server, file)]).returncode:
                sys.exit(f"Could not download {name}. Check the internet connection and run this again.")
            prepare(raw, OUT / f"{name}.mp3")
            print("ready:", name)
            time.sleep(2)                                # be gentle with a free site
    print(f"{len(list(OUT.glob('*.mp3')))} of {len(LINES)} voice lines in {OUT}")
