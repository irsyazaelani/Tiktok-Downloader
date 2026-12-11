#!/usr/bin/env python3
"""
TikTok Downloader Engine (Python / Flask) — Cloud & Local Ready
Dual-engine: TikWM API (primary, fast HD No Watermark & Slideshows) + yt-dlp (fallback).
Ready for Render (Gunicorn), Railway, or Localhost.
"""

import os
import re
import time
import uuid
import zipfile
import tempfile
import platform
import threading
import subprocess
from pathlib import Path
from urllib.parse import urlparse

import requests
from flask import Flask, jsonify, request, send_from_directory, Response, abort

try:
    import yt_dlp
    HAS_YTDLP = True
except ImportError:
    HAS_YTDLP = False

BASE_DIR = Path(__file__).resolve().parent
IS_CLOUD = bool(
    os.environ.get("RENDER")
    or os.environ.get("VERCEL")
    or os.environ.get("RAILWAY_ENVIRONMENT")
    or os.environ.get("DYNO")
)

if IS_CLOUD:
    DOWNLOADS_DIR = Path(tempfile.gettempdir()) / "tiktok_downloads"
else:
    DOWNLOADS_DIR = BASE_DIR / "downloads"

DOWNLOADS_DIR.mkdir(parents=True, exist_ok=True)

app = Flask(__name__, static_folder=str(BASE_DIR), static_url_path="")

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/128.0.0.0 Safari/537.36"
)

JOBS = {}
JOBS_LOCK = threading.Lock()
FILE_TTL_SECONDS = 1800  # Auto-clean temp downloads after 30 minutes in cloud


def cleanup_old_files():
    """Remove stale temporary downloads so cloud container storage never fills up."""
    now = time.time()
    try:
        for path in DOWNLOADS_DIR.iterdir():
            if path.is_file() and (now - path.stat().st_mtime) > FILE_TTL_SECONDS:
                path.unlink(missing_ok=True)
    except Exception:
        pass


def clean_filename(name: str, fallback: str = "tiktok_media") -> str:
    name = re.sub(r'[\\/*?:"<>|\r\n\t]+', "_", (name or "").strip())
    name = re.sub(r"\s+", " ", name).strip(" ._")
    if not name:
        name = fallback
    return name[:80]


def format_bytes(num: int) -> str:
    if not num or num <= 0:
        return "--"
    for unit in ("B", "KB", "MB", "GB"):
        if num < 1024:
            return f"{num:.1f} {unit}" if unit != "B" else f"{int(num)} B"
        num /= 1024
    return f"{num:.1f} TB"


def format_duration(seconds) -> str:
    try:
        sec = int(float(seconds or 0))
    except (TypeError, ValueError):
        return "--"
    if sec <= 0:
        return "Photo"
    m, s = divmod(sec, 60)
    return f"{m}:{s:02d}"


def is_valid_tiktok_url(url: str) -> bool:
    if not url:
        return False
    try:
        parsed = urlparse(url.strip())
        if parsed.scheme not in ("http", "https"):
            return False
        host = (parsed.netloc or "").lower()
        return "tiktok.com" in host or "douyin.com" in host
    except Exception:
        return False


def fetch_via_tikwm(url: str) -> dict:
    """Primary fast resolver using TikWM public API (supports HD No Watermark, MP3, Slideshows)."""
    resp = requests.post(
        "https://www.tikwm.com/api/",
        data={"url": url, "hd": 1},
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/json, text/plain, */*",
            "Referer": "https://www.tikwm.com/",
        },
        timeout=20,
    )
    resp.raise_for_status()
    payload = resp.json()
    if payload.get("code") != 0 or not payload.get("data"):
        raise RuntimeError(payload.get("msg") or "TikWM could not resolve this TikTok link.")

    d = payload["data"]
    author = d.get("author") or {}
    images = d.get("images") or []
    is_slideshow = len(images) > 0

    hd_url = d.get("hdplay") or ""
    sd_url = d.get("play") or ""
    wm_url = d.get("wmplay") or ""
    music_url = d.get("music") or (d.get("music_info") or {}).get("play") or ""

    qualities = []
    if is_slideshow:
        qualities.append({
            "id": "slideshow_zip",
            "label": f"All Photos ZIP ({len(images)} slides)",
            "type": "slideshow",
            "ext": "zip",
            "url": "",
            "size": None,
        })
    if hd_url:
        qualities.append({
            "id": "hd_nowm",
            "label": "HD No Watermark (MP4)",
            "type": "video",
            "ext": "mp4",
            "url": hd_url,
            "size": d.get("hd_size"),
        })
    if sd_url and sd_url != hd_url:
        qualities.append({
            "id": "sd_nowm",
            "label": "Standard No Watermark (MP4)",
            "type": "video",
            "ext": "mp4",
            "url": sd_url,
            "size": d.get("size"),
        })
    if music_url:
        qualities.append({
            "id": "audio_mp3",
            "label": "Original Audio (MP3)",
            "type": "audio",
            "ext": "mp3",
            "url": music_url,
            "size": None,
        })
    if wm_url and not is_slideshow:
        qualities.append({
            "id": "wm_mp4",
            "label": "With Watermark (MP4)",
            "type": "video",
            "ext": "mp4",
            "url": wm_url,
            "size": d.get("wm_size"),
        })

    return {
        "engine": "tikwm",
        "id": str(d.get("id") or uuid.uuid4().hex[:10]),
        "url": url,
        "is_slideshow": is_slideshow,
        "caption": d.get("title") or "TikTok Post",
        "cover": d.get("cover") or d.get("origin_cover") or "",
        "preview_video": sd_url or hd_url,
        "preview_audio": music_url,
        "images": images,
        "creator": {
            "name": author.get("nickname") or "TikTok Creator",
            "handle": f"@{author.get('unique_id', 'creator')}",
            "avatar": author.get("avatar") or "",
        },
        "stats": {
            "views": d.get("play_count", 0),
            "likes": d.get("digg_count", 0),
            "comments": d.get("comment_count", 0),
            "shares": d.get("share_count", 0),
            "duration": format_duration(d.get("duration", 0)),
        },
        "qualities": qualities,
    }


def fetch_via_ytdlp(url: str) -> dict:
    """Automatic fallback resolver using yt-dlp."""
    if not HAS_YTDLP:
        raise RuntimeError("yt-dlp is not installed for fallback.")

    ydl_opts = {
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,
        "noplaylist": True,
    }
    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(url, download=False)

    video_url = info.get("url") or ""
    if not video_url and info.get("formats"):
        mp4s = [f for f in info["formats"] if f.get("ext") == "mp4" and f.get("url")]
        if mp4s:
            video_url = mp4s[-1]["url"]

    qualities = [
        {
            "id": "ytdlp_hd",
            "label": "Best Quality No Watermark (MP4)",
            "type": "video",
            "ext": "mp4",
            "url": video_url,
            "use_ytdlp": True,
            "size": info.get("filesize") or info.get("filesize_approx"),
        },
        {
            "id": "ytdlp_audio",
            "label": "Extract Audio (MP3/M4A)",
            "type": "audio",
            "ext": "mp3",
            "url": video_url,
            "use_ytdlp": True,
            "size": None,
        },
    ]

    return {
        "engine": "yt-dlp",
        "id": str(info.get("id") or uuid.uuid4().hex[:10]),
        "url": url,
        "is_slideshow": False,
        "caption": info.get("description") or info.get("title") or "TikTok Video",
        "cover": info.get("thumbnail") or "",
        "preview_video": video_url,
        "preview_audio": "",
        "images": [],
        "creator": {
            "name": info.get("creator") or info.get("uploader") or "TikTok Creator",
            "handle": f"@{info.get('uploader_id') or info.get('uploader') or 'creator'}",
            "avatar": "",
        },
        "stats": {
            "views": info.get("view_count") or 0,
            "likes": info.get("like_count") or 0,
            "comments": info.get("comment_count") or 0,
            "shares": info.get("repost_count") or 0,
            "duration": format_duration(info.get("duration") or 0),
        },
        "qualities": qualities,
    }


def update_job(job_id: str, **kwargs):
    with JOBS_LOCK:
        if job_id in JOBS:
            JOBS[job_id].update(kwargs)


def is_cancelled(job_id: str) -> bool:
    with JOBS_LOCK:
        job = JOBS.get(job_id)
        return bool(job and job.get("cancel_requested"))


def run_download_job(job_id: str, params: dict):
    try:
        if IS_CLOUD:
            cleanup_old_files()

        update_job(job_id, status="downloading", pct=2.0, speed="Connecting...")
        media_type = params.get("type", "video")
        ext = params.get("ext", "mp4")
        title = clean_filename(params.get("title") or "tiktok")
        post_id = clean_filename(params.get("post_id") or job_id[:6])
        filename = f"{title}_{post_id}.{ext}"
        dest_path = DOWNLOADS_DIR / filename

        # Case 1: Slideshow ZIP download
        if media_type == "slideshow":
            images = params.get("images") or []
            if not images:
                raise RuntimeError("No slideshow images found for this post.")

            total = len(images)
            with zipfile.ZipFile(dest_path, "w", zipfile.ZIP_DEFLATED) as zf:
                for idx, img_url in enumerate(images, start=1):
                    if is_cancelled(job_id):
                        dest_path.unlink(missing_ok=True)
                        update_job(job_id, status="cancelled", speed="Cancelled")
                        return

                    r = requests.get(
                        img_url,
                        headers={"User-Agent": USER_AGENT, "Referer": "https://www.tiktok.com/"},
                        timeout=25,
                    )
                    r.raise_for_status()
                    zf.writestr(f"slide_{idx:02d}.jpg", r.content)
                    pct = round((idx / total) * 100.0, 1)
                    update_job(job_id, pct=pct, speed=f"Slide {idx}/{total}")

            size_bytes = dest_path.stat().st_size
            update_job(
                job_id,
                status="done",
                pct=100.0,
                speed="Complete",
                filename=filename,
                filesize=format_bytes(size_bytes),
                download_url=f"/api/files/{filename}",
            )
            return

        # Case 2: Direct HTTP streaming download (TikWM HD/SD/MP3)
        media_url = params.get("media_url") or ""
        if media_url and not params.get("use_ytdlp"):
            with requests.get(
                media_url,
                headers={"User-Agent": USER_AGENT, "Referer": "https://www.tiktok.com/"},
                stream=True,
                timeout=30,
            ) as r:
                r.raise_for_status()
                total_size = int(r.headers.get("Content-Length") or 0)
                downloaded = 0
                start_t = time.time()

                with open(dest_path, "wb") as f:
                    for chunk in r.iter_content(chunk_size=1024 * 64):
                        if is_cancelled(job_id):
                            f.close()
                            dest_path.unlink(missing_ok=True)
                            update_job(job_id, status="cancelled", speed="Cancelled")
                            return
                        if not chunk:
                            continue
                        f.write(chunk)
                        downloaded += len(chunk)
                        elapsed = max(time.time() - start_t, 0.05)
                        spd = format_bytes(downloaded / elapsed) + "/s"
                        if total_size > 0:
                            pct = min(99.5, round((downloaded / total_size) * 100.0, 1))
                        else:
                            pct = min(95.0, round(downloaded / (1024 * 1024) * 10, 1))
                        update_job(job_id, pct=pct, speed=spd)

            size_bytes = dest_path.stat().st_size
            update_job(
                job_id,
                status="done",
                pct=100.0,
                speed="Complete",
                filename=filename,
                filesize=format_bytes(size_bytes),
                download_url=f"/api/files/{filename}",
            )
            return

        # Case 3: yt-dlp fallback download
        if not HAS_YTDLP:
            raise RuntimeError("Direct stream unavailable and yt-dlp is not installed.")

        out_tmpl = str(DOWNLOADS_DIR / f"{title}_{post_id}.%(ext)s")

        def progress_hook(d):
            if is_cancelled(job_id):
                raise RuntimeError("Download cancelled by user.")
            if d.get("status") == "downloading":
                total = d.get("total_bytes") or d.get("total_bytes_estimate") or 0
                dl = d.get("downloaded_bytes") or 0
                pct = round((dl / total) * 100.0, 1) if total else 50.0
                spd = format_bytes(d.get("speed") or 0) + "/s" if d.get("speed") else "--"
                update_job(job_id, pct=pct, speed=spd)

        ydl_opts = {
            "outtmpl": out_tmpl,
            "quiet": True,
            "no_warnings": True,
            "progress_hooks": [progress_hook],
            "format": "bestaudio/best" if media_type == "audio" else "best[ext=mp4]/best",
        }
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(params.get("source_url"), download=True)
            final_path = Path(ydl.prepare_filename(info))

        size_bytes = final_path.stat().st_size if final_path.exists() else 0
        update_job(
            job_id,
            status="done",
            pct=100.0,
            speed="Complete",
            filename=final_path.name,
            filesize=format_bytes(size_bytes),
            download_url=f"/api/files/{final_path.name}",
        )

    except Exception as exc:
        if is_cancelled(job_id):
            update_job(job_id, status="cancelled", speed="Cancelled")
        else:
            update_job(job_id, status="error", error=str(exc))


# ================= ROUTES =================

@app.route("/")
def serve_index():
    return send_from_directory(BASE_DIR, "index.html")


@app.route("/api/health", methods=["GET"])
def api_health():
    return jsonify({
        "ok": True,
        "cloud": IS_CLOUD,
        "engines": {
            "tikwm": True,
            "ytdlp": HAS_YTDLP,
        },
        "downloads_dir": str(DOWNLOADS_DIR),
    })


@app.route("/api/inspect", methods=["POST"])
def api_inspect():
    body = request.get_json(silent=True) or {}
    url = (body.get("url") or "").strip()
    if not is_valid_tiktok_url(url):
        return jsonify({"ok": False, "error": "Please paste a valid TikTok URL (tiktok.com or vt.tiktok.com)."}), 400

    tikwm_err = None
    try:
        data = fetch_via_tikwm(url)
        return jsonify({"ok": True, "data": data})
    except Exception as e:
        tikwm_err = str(e)

    if HAS_YTDLP:
        try:
            data = fetch_via_ytdlp(url)
            return jsonify({"ok": True, "data": data})
        except Exception as e2:
            return jsonify({"ok": False, "error": f"TikWM: {tikwm_err} | yt-dlp: {e2}"}), 502

    return jsonify({"ok": False, "error": tikwm_err or "Failed to inspect TikTok link."}), 502


@app.route("/api/proxy", methods=["GET"])
def api_proxy():
    """Streams TikTok media/thumbnails through the server to prevent browser CORS/403 blocks."""
    target = (request.args.get("url") or "").strip()
    if not target or not target.startswith(("http://", "https://")):
        abort(400)

    headers = {
        "User-Agent": USER_AGENT,
        "Referer": "https://www.tiktok.com/",
    }
    if "Range" in request.headers:
        headers["Range"] = request.headers["Range"]

    try:
        upstream = requests.get(target, headers=headers, stream=True, timeout=25)
    except Exception:
        abort(502)

    excluded = {"content-encoding", "transfer-encoding", "connection"}
    resp_headers = [
        (k, v) for k, v in upstream.headers.items() if k.lower() not in excluded
    ]
    return Response(
        upstream.iter_content(chunk_size=1024 * 64),
        status=upstream.status_code,
        headers=resp_headers,
        content_type=upstream.headers.get("Content-Type", "application/octet-stream"),
    )


@app.route("/api/download", methods=["POST"])
def api_download():
    body = request.get_json(silent=True) or {}
    job_id = uuid.uuid4().hex
    with JOBS_LOCK:
        JOBS[job_id] = {
            "id": job_id,
            "status": "queued",
            "pct": 0.0,
            "speed": "--",
            "filename": "",
            "filesize": "",
            "download_url": "",
            "error": "",
            "cancel_requested": False,
        }

    t = threading.Thread(target=run_download_job, args=(job_id, body), daemon=True)
    t.start()
    return jsonify({"ok": True, "job_id": job_id})


@app.route("/api/job/<job_id>", methods=["GET"])
def api_job_status(job_id):
    with JOBS_LOCK:
        job = JOBS.get(job_id)
        if not job:
            return jsonify({"ok": False, "error": "Job not found."}), 404
        return jsonify({"ok": True, "job": dict(job)})


@app.route("/api/job/<job_id>/cancel", methods=["POST"])
def api_job_cancel(job_id):
    with JOBS_LOCK:
        if job_id in JOBS:
            JOBS[job_id]["cancel_requested"] = True
            return jsonify({"ok": True})
    return jsonify({"ok": False, "error": "Job not found."}), 404


@app.route("/api/files/<path:filename>", methods=["GET"])
def api_serve_file(filename):
    safe_name = os.path.basename(filename)
    target = DOWNLOADS_DIR / safe_name
    if not target.exists():
        abort(404)
    return send_from_directory(DOWNLOADS_DIR, safe_name, as_attachment=True)


@app.route("/api/open-folder", methods=["POST"])
def api_open_folder():
    if IS_CLOUD:
        return jsonify({
            "ok": False,
            "error": "Cloud mode active — click 'Save to Device' to save directly to your phone or PC.",
        })
    try:
        system = platform.system()
        if system == "Windows":
            os.startfile(str(DOWNLOADS_DIR))
        elif system == "Darwin":
            subprocess.Popen(["open", str(DOWNLOADS_DIR)])
        else:
            subprocess.Popen(["xdg-open", str(DOWNLOADS_DIR)])
        return jsonify({"ok": True, "path": str(DOWNLOADS_DIR)})
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 500


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    print(f"TikTok Downloader Engine running at http://127.0.0.1:{port}")
    print(f"Downloads folder: {DOWNLOADS_DIR}")
    app.run(host="0.0.0.0", port=port, debug=False, threaded=True)
