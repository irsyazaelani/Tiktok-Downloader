# ZaeLabs — TikTok Downloader

Aplikasi web **TikTok Downloader** berbasis Python (Flask) dengan tampilan **Light Aura** (*clean glassmorphism*) dan **ZaeCore Engine v2.4**. Mendukung unduhan video TikTok tanpa watermark, ekstraksi audio MP3, serta pratinjau slideshow foto.

## Fitur Utama
- **No Watermark Video:** Unduh video TikTok dalam kualitas HD maupun Standard MP4 tanpa watermark.
- **Original Audio (MP3):** Ekstrak dan simpan audio asli dari postingan TikTok.
- **Photo Slideshow:** Lihat dan unduh seluruh slide foto pada postingan carousel TikTok.
- **Creator Metrics & Library:** Menampilkan statistik kreator (Views, Likes, Duration), riwayat *Pin*, serta **Saved Downloads Library** di ikon folder.

## Struktur File
```text
TikTok-Downloader/
├── index.html               # Halaman utama (UI Light Aura & logo 3D)
├── server.py                # Backend Flask, API resolver & proxy media
├── tiktok-downloader.js     # Logika frontend, preview & download library
├── theme-ui.js              # Panel info engine, log aktivitas & notifikasi
├── requirements.txt         # Dependensi Python
└── vercel.json              # Konfigurasi routing deployment Vercel
```

## Cara Menjalankan di Lokal (Laptop / PC)
1. **Pastikan Python 3.9+ sudah terpasang** di komputer kamu.
2. **Clone atau ekstrak project ini**, lalu buka folder project di terminal / VS Code:
   ```bash
   git clone [https://github.com/irsyazaelani/TikTok-Downloader.git](https://github.com/irsyazaelani/TikTok-Downloader.git)
   cd TikTok-Downloader
   ```
3. **Install library yang dibutuhkan:**
   ```bash
   pip install -r requirements.txt
   ```
4. **Jalankan server lokal:**
   ```bash
   python server.py
   ```
5. **Buka di browser:** Kunjungi `http://127.0.0.1:5000`.

## Cara Deploy ke Vercel
1. **Upload seluruh file** ke folder paling luar (*root*) repository GitHub kamu (sejajar dengan `vercel.json`).
2. Buka [vercel.com](https://vercel.com) dan login menggunakan akun GitHub.
3. Klik **Add New...** → **Project**, lalu pilih repository **TikTok-Downloader**.
4. Biarkan pengaturan build default (otomatis terbaca dari `vercel.json`), lalu klik **Deploy**.
5. Tunggu hingga status berubah menjadi **Ready**, lalu buka domain `.vercel.app` milikmu.

## Cara Menggunakan
1. Salin link video atau slideshow dari aplikasi/web TikTok (`tiktok.com` atau `vt.tiktok.com`).
2. Tempel (*Paste*) link ke kolom input di bagian bawah layar.
3. Pilih mode (**No Watermark**, **Audio MP3**, **Slideshow**, atau **Creator
