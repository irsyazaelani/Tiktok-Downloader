# TikTok Downloader — Aura UI

Full-stack TikTok Downloader (HD No Watermark MP4, Original Audio MP3, Photo Slideshow ZIP, and Creator Metrics) powered by Python Flask (`TikWM` + `yt-dlp` fallback).

## Deploy ke Render (Direkomendasikan — 100% Gratis & Support Video HD Besar)

1. Upload seluruh isi folder ini ke repository GitHub baru (public atau private).
2. Buka [render.com](https://render.com) dan login dengan GitHub.
3. Pilih **New +** -> **Blueprint** (otomatis membaca `render.yaml`) atau **Web Service** dan pilih repository kamu.
4. Klik **Apply / Deploy** — dalam 1–2 menit web sudah online dan bisa langsung diakses dari HP maupun PC.

> **Catatan:** Konfigurasi `gunicorn --workers 1 --threads 8` pada `render.yaml` memastikan progress bar unduhan real-time tetap sinkron dan file sementara otomatis dibersihkan setiap 30 menit.

## Jalankan di Lokal (PC / Laptop)

```bash
pip install -r requirements.txt
python server.py
```

Buka `http://127.0.0.1:5000` di browser.
