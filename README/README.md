# ASTA

**WhatsApp Multi-Device Bot · 5-Leaf Grimoire • Anti-Magic System**

Versi: **2.0.0** · Tema: **Black Clover — Anti-Magic** · Maintainer: **Alfredo Philia** · Source: **Komunikasi**

ASTA adalah bot WhatsApp Multi-Device berbasis **Node.js >= 20 Native ESM** dan paket resmi **`baileys@^7.1.1`** (`WhiskeySockets/Baileys`). Proyek ini dirancang untuk berjalan stabil sebagai proses persisten di panel **Pterodactyl (Linux / Node.js)** dengan arsitektur plugin modular, isolasi database per nomor bot, serta dukungan *hybrid engine* opsional (Go, Rust N-API, dan Python AI).

---

## Daftar Isi

- [Ringkasan Sistem](#ringkasan-sistem)
- [Arsitektur & Jalur Koneksi](#arsitektur--jalur-koneksi)
- [Persyaratan & Instalasi](#persyaratan--instalasi)
- [Menjalankan Bot](#menjalankan-bot)
- [Konfigurasi & Environment](#konfigurasi--environment)
- [Penyimpanan Data & Session](#penyimpanan-data--session)
- [Sistem Plugin & Standar Command](#sistem-plugin--standar-command)
- [Kategori Command & Gaya Menu](#kategori-command--gaya-menu)
- [Communication Center & Persistent Scheduler](#communication-center--persistent-scheduler)
- [Pemeriksaan & Pengujian](#pemeriksaan--pengujian)
- [Struktur Proyek](#struktur-proyek)
- [Dokumentasi Terkait](#dokumentasi-terkait)
- [Keamanan & Lisensi](#keamanan--lisensi)

---

## Ringkasan Sistem

- **Runtime:** **Node.js >= 20** dengan **Native ESM murni** (`"type": "module"` pada root `package.json` dan `src/package.json`, tanpa cakupan CommonJS).
- **WhatsApp Engine:** `baileys@^7.1.1` resmi dari npm registry, dengan *adapter* koneksi, *auth storage* (`json` / `sqlite`), manajemen *session*, dan resolusi JID/LID Baileys v7 di `src/core/`.
- **Sistem Plugin:** **276 file plugin** aktif pada **17 kategori** di `src/bot/plugins/<kategori>/` yang dimuat secara dinamis menggunakan ESM `import()` beserta *hot-reload* otomatis.
- **Standar Command:** **404 aksi logis** dengan total **1.212 nama command unik** (setiap aksi logis wajib mendeklarasikan **tepat 3 nama unik** berurutan di array `commands`).
- **Penyimpanan:** Database lokal JSON (`data/database.json`) dengan sinkronisasi opsional ke MongoDB Cloud yang diisolasi **per nomor bot** (`_id: bot_<nomor>`). Session WhatsApp selalu tersimpan lokal di `session/`.
- **Arsitektur Hibrida (Plan A + E + F):**
  - **Plan A — Go Media Foundry (`engines/go-media/`):** Konversi sticker WebP + EXIF, video ke MP3, dan MP3 ke VN Opus via Unix Domain Socket / HTTP lokal dengan fallback `ffmpeg-static`.
  - **Plan E — Rust N-API Core (`engines/rust-core/`):** `MessageDeduper`, `scoreSpamSignal`, dan `sha256Hex` native in-process dengan fallback JavaScript murni.
  - **Plan F — Python AI & Vision Worker (`engines/python-ai/`):** Server FastAPI untuk `rembg`, *upscale* (`Real-ESRGAN` ONNX), OCR, Whisper STT, dan Neural TTS dengan mekanisme *auto-wake* serta *idle auto-sleep*.

---

## Arsitektur & Jalur Koneksi

```text
Panel Pterodactyl (Node.js >= 20 Native ESM)
        │
        ▼
   index.js  ──►  src/core/bot.js  ──►  baileys@^7.1.1 (WhatsApp MD)
        │                                       │
        │                                       ▼
        │                            src/core/message.js (dispatcher)
        ▼                                       │
   settings.js                                  ▼
   src/config/identity.js            src/core/plugins.js (ESM loader & registry)
                                                │
                                                ▼
                                 src/bot/plugins/<kategori>/<fitur>.js
                                                │
                                                ▼
                           src/services/*  ·  src/utils/*  ·  src/core/*
```

Prinsip desain utama:

1. **Invariansi Koneksi & ESM:** Jalur bootstrap, `src/core/bot.js`, `src/core/session.js`, `src/core/baileys.js`, `src/core/message.js`, dan resolusi JID/LID dijaga ketat agar *pairing* dan *reconnect* tetap stabil. Detail kontrak ada di [`docs/architecture/connection-invariance.md`](../docs/architecture/connection-invariance.md).
2. **Satu Fitur Satu File:** Deklarasi `name`, array `commands` (kelipatan 3), izin eksekusi, dan `execute()` dikelola mandiri di tiap file plugin.
3. **Layanan Terpusat:** Logika bersama berada di `src/services/` (termasuk `src/services/scrapers/*.mjs`), sedangkan utilitas umum berada di `src/utils/`.

---

## Persyaratan & Instalasi

- **Node.js >= 20.0.0** (direkomendasikan Node 20 atau 22 pada egg JavaScript/Node.js Pterodactyl).
- **npm** dengan konfigurasi `.npmrc` (`allow-git=all`, `legacy-peer-deps=true`).
- **ffmpeg-static** sudah terpasang otomatis sebagai dependency utama untuk pemrosesan audio/video/stiker.
- **Go / Rust (Cargo) / Python 3** *(opsional)*: Hanya dibutuhkan bila ingin membangun *hybrid engines* Plan A, E, dan F; tanpa compiler tersebut, bot tetap berjalan normal menggunakan jalur fallback Node.js.

```bash
# 1. Pasang dependency Node.js
npm install --no-audit --no-fund

# 2. (Opsional) Bangun engine hibrida Plan A (Go), Plan E (Rust), & Plan F (Python AI)
npm run setup:hybrids
```

Saat `npm install` selesai, hook `postinstall` (`scripts/patch-baileys.mjs`) diterapkan otomatis. Sebelum bot menyala, `scripts/prestart.mjs` juga memverifikasi kelengkapan dependency dan kesiapan aset *hybrid engine*.

---

## Menjalankan Bot

```bash
npm start
```

Perintah `npm start` menjalankan `node index.js --pairing-code` (didahului `prestart`).

- Pada login awal, ikuti prompt **pairing code** (default) atau QR pada konsol.
- Untuk deployment yang sudah berjalan, **cadangkan terlebih dahulu** dan pertahankan folder `data/`, `session/`, `node_modules/`, serta file `.env` / variabel environment panel.

---

## Konfigurasi & Environment

| Lokasi | Fungsi |
|---|---|
| `src/config/identity.js` | Sumber tunggal identitas publik ASTA (nama bot, tagline, theme, owner, channel resmi, default payment, dan template pesan `global.mess`). |
| `settings.js` | Konfigurasi runtime: nomor owner, mode pairing, MongoDB, API base/key, media, pembayaran, dan pemuatan override identitas dari database. |
| `.env` / `.env.example` | Kredensial dan parameter runtime per environment (divalidasi oleh `src/utils/env-schema.js`). |
| `.npmrc` | Pengaturan instalasi npm (`allow-git=all`, `legacy-peer-deps=true`). |

### Variabel Environment yang Didukung

| Variabel | Kegunaan |
|---|---|
| `OWNER_NUMBER` | Nomor owner dalam format internasional tanpa `+`. |
| `CUSTOM_PAIRING` | Kode pairing kustom tepat 8 karakter (default `12345678`). |
| `PAIRING_NUMBER` / `BOT_NUMBER` | Nomor WhatsApp bot untuk *headless pairing*. |
| `MONGO_URI` | URI koneksi MongoDB (`mongodb://` atau `mongodb+srv://`). Jika kosong, bot memakai JSON lokal. |
| `MONGO_DB_NAME` | Nama database MongoDB (default `asta_ai` di `settings.js`). |
| `AUTH_STORAGE` | Mode penyimpanan auth session (`json` atau `sqlite`). |
| `CACHE_SCALE` | Skala ukuran cache internal (`1`–`8`, otomatis menyesuaikan RAM jika tidak diisi). |
| `DISABLE_HOT_RELOAD` | Set `true` untuk menonaktifkan *hot-reload* plugin otomatis. |
| `API_BASE_URL` / `API_KEY` | Endpoint dan API key layanan eksternal. |
| `AM_API_BASE` | Endpoint worker Alight Motion. |
| `PORT` | Port HTTP health server (opsional untuk PaaS). |
| `FFMPEG_PATH` | Path biner `ffmpeg` kustom (opsional). |

---

## Penyimpanan Data & Session

- **Database Lokal:** Disimpan di `data/database.json` (dibuat otomatis saat inisialisasi pertama).
- **MongoDB Cloud (Opsional):** Jika `MONGO_URI` diisi, database disinkronkan dengan isolasi slot per nomor bot (`_id: bot_<nomor>`), sehingga pengaturan seperti `setmenu`, owner, premium, grup, dan progres user tidak saling menimpa antar instance.
- **Session WhatsApp:** Selalu disimpan lokal di folder `session/` (`global.mongoSession = false`), tidak pernah dikirim ke MongoDB.

---

## Sistem Plugin & Standar Command

- **Lokasi & Loader:** `src/core/plugins.js` memindai `src/bot/plugins/<kategori>/` secara rekursif. File berawalan `_` diperlakukan sebagai helper dan tidak didaftarkan sebagai plugin.
- **Kontrak 3 Command Unik:** Setiap aksi logis dalam plugin **wajib** memiliki tepat **3 nama command unik** secara berurutan (kanonis, alias, singkatan) tanpa blok `commandAliases` lama.
- **Validasi & Hot-Reload:** Registry memvalidasi ID plugin unik, benturan nama antar command, serta *reserved commands*. Perubahan file `.js` di folder plugin memicu reload otomatis (kecuali `DISABLE_HOT_RELOAD=true`) dengan mekanisme *fail-safe* mempertahankan snapshot terakhir yang valid.
- **Tooling Terkait:** `src/utils/plugin-registry.js`, `src/utils/plugin-inspector.js`, dan `src/utils/command-aliases.js`.

---

## Kategori Command & Gaya Menu

Sebanyak **276 file plugin** tersebar ke dalam **17 kategori** berikut:

| Kategori | File | Kategori | File |
|---|---:|---|---:|
| `group` | 57 | `maker` | 8 |
| `richgame` | 57 | `channel` | 4 |
| `tools` | 31 | `inspector` | 4 |
| `owner` | 25 | `islami` | 4 |
| `downloader` | 20 | `search` | 4 |
| `setup` | 17 | `ai` | 3 |
| `sticker` | 16 | `menu` | 3 |
| `extras` | 11 | `stalk` | 2 |
| `am` | 10 | | |

Selain perintah bot di WhatsApp, kategori `richgame` juga didukung **37 file HTML interaktif** di `src/games/richgames/`.

Daftar lengkap seluruh 404 aksi logis dan 1.212 nama command terdokumentasi di [`docs/reference/command-aliases.md`](../docs/reference/command-aliases.md).

### Gaya Tampilan Menu (`setmenu` 1–5)

Dikelola oleh `src/services/menu-renderer.js` dan `src/services/menu-registry.js` dengan aset pada `assets/media/`:

1. **Interactive Deck (Default — `menuv1.mp4`):** 1 pesan interaktif berisi header media/GIF, info bot & user, tombol kategori, serta quoted lokasi/banner waktu.
2. **Rich HTML 9:16 (`menuv2.jpg`):** Papan web interaktif 9:16 tema ASTA dengan foto brand kiri atas, *live search*, dan filter kategori.
3. **Document Thumbnail (`menuv3.png` / `menuv3.jpg`):** Dokumen dengan header `externalAdReply` dan caption terstruktur.
4. **Square GIF 1:1 (`menuv4.mp4`):** Video GIF 1:1 dengan caption terstruktur tanpa tombol.
5. **Wide GIF + Readmore (`menuv5.mp4`):** GIF lebar 16:9 dengan quoted centang biru dan daftar menu di balik *Baca Selengkapnya*.

---

## Communication Center & Persistent Scheduler

- **Communication Center (`src/utils/communication-center.js`):** Mendukung opt-in/opt-out penerima via chat pribadi, pengelolaan template oleh owner, serta *Campaign Manager* (draft, konfirmasi eksplisit, snapshot maksimal 100 penerima, jeda bertahap, pause/resume/cancel, dan *recovery* aman pasca-restart tanpa *auto-resume* pada attempt `uncertain`).
- **Persistent Scheduler (`src/utils/persistent-scheduler.js`):** Penjadwalan kampanye persisten dengan validasi IANA timezone, kalender/DST, dan pengecekan status koneksi socket utama sebelum eksekusi.

---

## Pemeriksaan & Pengujian

Seluruh validasi wajib proyek dijalankan dari root direktori:

```bash
npm run check:syntax       # Pemeriksaan sintaks seluruh 412 file JS/ESM
npm run audit:commands     # Audit kontrak 3 nama command unik per aksi logis
npm run audit:connection   # Verifikasi invariansi koneksi, ESM, & Baileys v7
npm test                   # Menjalankan seluruh 96 unit test (node --test test/*.test.js)
```

Script pemeriksaan tambahan:

```bash
npm run check:baileys                      # Uji ekspor ESM Baileys v7 yang terpasang
node scripts/check-command-conflicts.js    # Cek benturan nama command lintas plugin
node scripts/analyze-plugin-inventory.js   # Inventaris file plugin & kategori
```

> Catatan: Unit test dan audit statis menggunakan transport *mock* sehingga memverifikasi kontrak internal kode, bukan koneksi WhatsApp *live* atau ketersediaan API pihak ketiga.

---

## Struktur Proyek

```text
.
├── assets/media/          # Aset media menu (menu.jpg, menu.ogg, menuv1..menuv5)
├── data/                  # Database runtime lokal (database.json, startup.log)
├── docs/
│   ├── architecture/      # Dokumen arsitektur & invariansi koneksi
│   └── reference/         # Peta lengkap command & alias
├── engines/
│   ├── go-media/          # Plan A: Go Media Foundry
│   ├── python-ai/         # Plan F: Python AI & Vision Worker (FastAPI)
│   └── rust-core/         # Plan E: Rust N-API Core
├── README/                # Dokumentasi utama (README, SETUP, CONTRIBUTING, NOTICE, Asta-Migration-Report)
├── scripts/               # Skrip audit, prestart, patch Baileys, & setup hybrid
├── src/
│   ├── bot/
│   │   ├── handlers/      # Handler command & menu
│   │   └── plugins/       # 276 file plugin dalam 17 kategori
│   ├── config/            # Single Source of Truth identitas (identity.js)
│   ├── core/              # Koneksi Baileys v7, session, database, loader plugin, cache
│   ├── games/richgames/   # 37 file HTML game interaktif
│   ├── handlers/          # Penghubung kompatibilitas handler
│   ├── services/          # Layanan bersama & scrapers/*.mjs
│   └── utils/             # Utilitas umum, registry, scheduler, & validasi env
├── test/                  # 96 unit test ESM (node --test)
├── index.js               # Entrypoint utama Native ESM
├── package.json           # Manifest paket & skrip validasi (v2.0.0)
└── settings.js            # Konfigurasi runtime utama
```

---

## Dokumentasi Terkait

- [`docs/architecture/project-structure.md`](../docs/architecture/project-structure.md) — Struktur proyek dan keputusan pemeliharaan
- [`docs/architecture/connection-invariance.md`](../docs/architecture/connection-invariance.md) — Kontrak invariansi koneksi & ESM Baileys v7
- [`docs/architecture/hybrid-architecture.md`](../docs/architecture/hybrid-architecture.md) — Cetak biru arsitektur hibrida (Plan A + E + F)
- [`docs/architecture/plugin-registry.md`](../docs/architecture/plugin-registry.md) — Spesifikasi plugin registry & inspektor
- [`docs/architecture/communication-center.md`](../docs/architecture/communication-center.md) — Alur Communication Center & Campaign Manager
- [`docs/architecture/persistent-scheduler.md`](../docs/architecture/persistent-scheduler.md) — Spesifikasi Persistent Scheduler
- [`docs/reference/command-aliases.md`](../docs/reference/command-aliases.md) — Peta lengkap 404 aksi & 1.212 command
- [`SETUP.md`](SETUP.md) — Panduan setup cepat untuk panel Pterodactyl & VPS
- [`Asta-Migration-Report.md`](Asta-Migration-Report.md) — Laporan standarisasi command & migrasi ASTA v2.0.0
- [`NOTICE.md`](NOTICE.md) — Atribusi sumber proyek dan lisensi
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — Panduan kontribusi

---

## Keamanan & Lisensi

- Jangan menyimpan token, API key, password, atau kredensial panel di `src/config/identity.js` maupun repositori publik.
- Jangan membagikan folder `session/` atau file `.env` yang berisi konfigurasi aktif.
- Proyek ini berlisensi **MIT** dengan atribusi sumber proyek **Komunikasi**; rujuk [`LICENSE`](../LICENSE) dan [`NOTICE.md`](NOTICE.md) sebelum melakukan redistribusi.
