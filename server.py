#!/usr/bin/env python3
"""
TikTok Downloader Engine — Vercel Serverless Edition (Flask + TikWM)
"""

import uuid
from pathlib import Path
from urllib.parse import urlparse

import requests
from flask import Flask, jsonify, request, send_from_directory, Response, abort

BASE_DIR = Path(__file__).resolve().parent
app = Flask(__name__, static_folder=str(BASE_DIR), static_url_path="")

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/128.0.0.0 Safari/537.36"
)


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
            "id": "slideshow_all",
            "label": f"Download Slides ({len(images)} photos)",
            "type": "slideshow",
            "ext": "jpg",
            "url": images[0],
        })
    if hd_url:
        qualities.append({
            "id": "hd_nowm",
            "label": "HD No Watermark (MP4)",
            "type": "video",
            "ext": "mp4",
            "url": hd_url,
        })
    if sd_url and sd_url != hd_url:
        qualities.append({
            "id": "sd_nowm",
            "label": "Standard No Watermark (MP4)",
            "type": "video",
            "ext": "mp4",
            "url": sd_url,
        })
    if music_url:
        qualities.append({
            "id": "audio_mp3",
            "label": "Original Audio (MP3)",
            "type": "audio",
            "ext": "mp3",
            "url": music_url,
        })
    if wm_url and not is_slideshow:
        qualities.append({
            "id": "wm_mp4",
            "label": "With Watermark (MP4)",
            "type": "video",
            "ext": "mp4",
            "url": wm_url,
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


@app.route("/")
def serve_index():
    return send_from_directory(BASE_DIR, "index.html")


@app.route("/api/health", methods=["GET"])
def api_health():
    return jsonify({
        "ok": True,
        "cloud": True,
        "engines": {"tikwm": True, "ytdlp": False},
    })


@app.route("/api/inspect", methods=["POST"])
def api_inspect():
    body = request.get_json(silent=True) or {}
    url = (body.get("url") or "").strip()
    if not is_valid_tiktok_url(url):
        return jsonify({"ok": False, "error": "Paste link TikTok yang valid (tiktok.com atau vt.tiktok.com)."}), 400
    try:
        return jsonify({"ok": True, "data": fetch_via_tikwm(url)})
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 502


@app.route("/api/proxy", methods=["GET"])
def api_proxy():
    """Proxy ringan untuk thumbnail/avatar agar tidak kena blokir CORS."""
    target = (request.args.get("url") or "").strip()
    if not target or not target.startswith(("http://", "https://")):
        abort(400)
    try:
        upstream = requests.get(
            target,
            headers={"User-Agent": USER_AGENT, "Referer": "https://www.tiktok.com/"},
            timeout=15,
        )
        return Response(
            upstream.content,
            status=upstream.status_code,
            content_type=upstream.headers.get("Content-Type", "image/jpeg"),
        )
    except Exception:
        abort(502)


@app.route("/api/open-folder", methods=["POST"])
def api_open_folder():
    return jsonify({
        "ok": False,
        "error": "Mode Vercel aktif — klik tombol Download untuk langsung simpan ke perangkat.",
    })
