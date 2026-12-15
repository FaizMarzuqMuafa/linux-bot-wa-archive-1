# Arsitektur Hibrida ASTA (Plan A + E + F)

ASTA `v2.0.0` menjalankan pola **Node.js Orchestrator + Multi-Language Engines** agar container **Pterodactyl Linux** tetap ringan dan responsif saat beban tinggi.

## Pembagian Lapisan

1. **Node.js ESM (`index.js`, `src/core/baileys.js`):**
   - Menangani koneksi WhatsApp (`baileys@^7.1.1`), seluruh 276 plugin, database `bot_<nomor>`, serta mengoordinasikan proses pendamping melalui `src/core/sidecar-supervisor.js`.
2. **Plan E — Rust Native Core (`engines/rust-core/` + `src/core/native-bridge.js`):**
   - Modul `napi-rs` (`.node`) in-process untuk `MessageDeduper`, `scoreSpamSignal`, dan `sha256Hex`.
   - Jika binary `.node` belum dikompilasi untuk arsitektur host, `native-bridge.js` otomatis memakai implementasi JS murni dengan perilaku identik.
3. **Plan A — Go Media & Sticker Foundry (`engines/go-media/` + `src/services/media-bridge.js`):**
   - Server Go statis via Unix Domain Socket (`engines/go-media/media.sock`) atau HTTP lokal (`127.0.0.1:18741`).
   - Menangani `/sticker/webp` (konversi + injeksi EXIF WhatsApp), `/audio/mp3`, dan `/audio/vn` (Opus + 64-byte waveform) dengan worker pool terbatas dan `GOMEMLIMIT=256MiB`.
4. **Plan F — Python AI & Vision Worker (`engines/python-ai/` + `src/services/ai-bridge.js`):**
   - Server FastAPI untuk `rembg` (`/vision/rembg`), OCR (`/vision/ocr`), dan Whisper STT (`/audio/stt`).
   - Dikelola dengan **Auto-Wake & Auto-Sleep** (dimatikan otomatis setelah idle 5 menit / `PY_AI_IDLE_MS`) agar RAM panel tetap hemat.

## Build & Setup Otomatis

Jalankan:

```bash
npm run setup:hybrids
```

Script `scripts/setup-hybrids.mjs` otomatis membangun `go-media` (jika `go` tersedia), `rust-core` (jika `cargo` tersedia), dan `.venv` `python-ai` (jika `python3` tersedia). Jika salah satu compiler tidak tersedia di container, bot tetap menyala normal menggunakan jalur fallback Node.js/`ffmpeg-static`.
