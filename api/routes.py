"""Chomp back end: video/audio links → MP4 / MP3, using the standalone yt-dlp in ../bin."""
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

from nookkit.files import inside
from nookkit.jobs import Job

ROOT = Path(__file__).resolve().parent.parent
YTDLP = ROOT / "bin" / "yt-dlp"
OUT_DIR = Path.home() / "Downloads" / "Chomp"
VIDEO_HEIGHTS = {"2160", "1440", "1080", "720", "480", "360"}
AUDIO_KBPS = {"320", "256", "192", "128"}
MEDIA = {".mp3", ".mp4", ".m4a", ".webm", ".mkv", ".opus"}
PROG = re.compile(r"PROG:\s*([\d.]+)%")

job = Job(status="idle", percent=0.0, part=1, title="", message="", file="", fmt="mp4")


def _extra_args():
    if not (YTDLP.exists() and shutil.which("node")):
        return []
    try:
        out = subprocess.run([sys.executable, str(YTDLP), "--help"], capture_output=True, text=True, timeout=30).stdout
        return ["--js-runtimes", "node"] if "--js-runtimes" in out else []
    except Exception:
        return []


EXTRA = _extra_args()


def video_format(quality):
    if quality not in VIDEO_HEIGHTS:  # "best"
        return "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b"
    h = f"[height<={quality}]"
    # prefer mp4/m4a at or below the chosen height, then any codec, then anything at all
    return f"bv*{h}[ext=mp4]+ba[ext=m4a]/b{h}[ext=mp4]/bv*{h}+ba/b{h}/bv*+ba/b"


def run_download(job, url, fmt, quality):
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    cmd = [
        sys.executable, str(YTDLP), url,
        "--no-playlist", "--newline", "--no-simulate", "--progress",
        "-o", str(OUT_DIR / "%(title)s.%(ext)s"),
        "--progress-template", "download:PROG:%(progress._percent_str)s",
        "--print", "before_dl:TITLE:%(title)s",
        "--print", "after_move:FILE:%(filepath)s",
        *EXTRA,
    ]
    if fmt == "mp3":
        kbps = quality if quality in AUDIO_KBPS else "192"
        cmd += ["-f", "bestaudio/best", "-x", "--audio-format", "mp3", "--audio-quality", f"{kbps}K"]
    else:
        cmd += ["-f", video_format(quality), "--merge-output-format", "mp4"]

    errors, last = [], 0.0
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
    for line in proc.stdout:
        line = line.strip()
        if line.startswith("TITLE:"):
            job.update(title=line[6:])
        elif line.startswith("FILE:"):
            job.update(file=line[5:])
        elif (m := PROG.search(line)):
            pct = float(m.group(1))
            if pct + 20 < last:  # a new stream started (video, then audio)
                job.update(part=job.get("part", 1) + 1)
            last = pct
            job.update(percent=pct, status="downloading")
        elif line.startswith("ERROR:"):
            errors.append(line[6:].strip())
        elif "[ExtractAudio]" in line or "[Merger]" in line:
            job.update(status="processing", percent=100.0)
    code = proc.wait()
    if code == 0:
        job.update(status="done", percent=100.0)
    else:
        job.update(status="error", message=errors[-1] if errors else f"yt-dlp stopped (code {code})")


def run_update(job):
    r = subprocess.run([sys.executable, str(YTDLP), "-U"], capture_output=True, text=True)
    lines = (r.stdout + r.stderr).strip().splitlines()
    job.update(status="updated" if r.returncode == 0 else "error", message=lines[-1] if lines else "")


# ---------- routes ----------
def status(req):
    return req.json({**job.snapshot(), "ready": YTDLP.exists(), "ffmpeg": bool(shutil.which("ffmpeg")),
                     "folder": str(OUT_DIR), "remote": req.remote})


def recent(req):
    """The latest finished files, newest first."""
    if not OUT_DIR.is_dir():
        return req.json({"files": []})
    files = sorted((p for p in OUT_DIR.iterdir() if p.is_file() and p.suffix.lower() in MEDIA),
                   key=lambda p: p.stat().st_mtime, reverse=True)[:8]
    return req.json({"files": [{"name": p.name, "size": p.stat().st_size, "time": p.stat().st_mtime,
                                "kind": "audio" if p.suffix.lower() in {".mp3", ".m4a", ".opus"} else "video"} for p in files]})


def download(req):
    url = req.str("url")
    if not re.match(r"^https?://\S+$", url):
        return req.error("That doesn't look like a link")
    fmt = "mp3" if req.body.get("fmt") == "mp3" else "mp4"
    if not job.start(run_download, url, fmt, req.str("quality", "best"), fmt=fmt, started=time.time()):
        return req.error("I'm still chewing the last one!", 409)
    return req.json({"ok": True, "seq": job.seq})


def update(req):
    if not job.start(run_update, status="updating"):
        return req.error("Busy! Try again when I'm done.", 409)
    return req.json({"ok": True})


def open_folder(req):
    if req.remote:
        return req.error("That only works on the PC", 403)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    subprocess.Popen(["xdg-open", str(OUT_DIR)])
    return req.json({"ok": True})


def get_file(req):
    """Send a finished file to the browser (how the phone saves it). ?name=… or the latest one."""
    name = req.query.get("name")
    f = OUT_DIR / name if name else Path(job.get("file") or "")
    if not f.is_file() or not inside(f, OUT_DIR):
        return req.error("No such file", 404)
    return req.file(f, download_name=f.name)


ROUTES = {
    "GET /status": status,
    "GET /recent": recent,
    "GET /file": get_file,
    "POST /download": download,
    "POST /update": update,
    "POST /open": open_folder,
}
