# Panduan Setup ASTA v2.0.0

Panduan singkat ini ditujukan bagi pengguna (**tingkat Amateur ke atas**) untuk menyiapkan, mengonfigurasi, dan menjalankan **ASTA v2.0.0** di panel **Pterodactyl (Linux / Node.js)** maupun VPS.

---

## 1. Spesifikasi Minimum

- **Runtime:** Node.js `>= 20.0.0` (direkomendasikan Node 20 atau 22, Native ESM).
- **Storage:** Minimal **5 GB** (untuk `node_modules`, engine hibrida, dan model AI lokal).
- **RAM:** Minimal **6 GB** (agar worker Node.js + Python AI berjalan stabil).
- **Estimasi Instalasi:** Sekitar **4–6 menit** tergantung kecepatan CPU/jaringan panel, karena `prestart` dan setup hibrida menyiapkan engine serta model AI lokal bawaan (bukan sekadar dependensi JS ringan).

---

## 2. Ekstrak & Siapkan File Environment

1. Ekstrak seluruh isi arsip `.zip` (struktur *flat-root*) langsung ke direktori root instance panel/server Anda.
2. Salin `.env.example` menjadi `.env`:

```bash
cp .env.example .env
```

3. Isi variabel penting di `.env`:

```env
OWNER_NUMBER=6287899151000
CUSTOM_PAIRING=12345678
PAIRING_NUMBER=628xxxxxxxxxx

# Opsional: kosongkan jika ingin memakai database lokal data/database.json
MONGO_URI=
MONGO_DB_NAME=asta_ai

# Opsional: json (default) atau sqlite
# AUTH_STORAGE=sqlite
# CACHE_SCALE=2
# DISABLE_HOT_RELOAD=false
```

4. *(Opsional)* Ubah identitas default bot (nama bot, packname, author, nama owner, URL saluran, nomor pembayaran) di `src/config/identity.js` atau `settings.js`, atau langsung dari chat setelah bot aktif melalui command kategori `setup` (`.setbotname`, `.setnamaowner`, `.setchannel`, `.setmenu`, dll.).

---

## 3. Instalasi Dependensi & Hybrid Engines

Jalankan di terminal root proyek:

```bash
npm install --no-audit --no-fund
```

Perintah di atas otomatis menjalankan `postinstall` (`scripts/patch-baileys.mjs`).

Untuk membangun *hybrid engines* (**Go Media**, **Rust N-API**, dan **Python AI**) secara manual sebelum start:

```bash
npm run setup:hybrids
```

> **Catatan:** Jika Go, Cargo (Rust), atau Python 3 belum tersedia di container Anda, bot tetap dapat berjalan normal menggunakan jalur *fallback* Node.js / `ffmpeg-static`. Jika ingin melewati pengecekan hybrid saat boot awal, jalankan dengan `SKIP_PRESTART_HYBRIDS=1 npm start`.

---

## 4. Validasi Sebelum Menjalankan Bot

Pastikan seluruh pemeriksaan statis dan unit test lolos:

```bash
npm run check:syntax
npm run audit:commands
npm run audit:connection
npm test
```

---

## 5. Menjalankan Bot & Pairing

Jalankan bot dengan perintah utama:

```bash
npm start
```

(`npm start` mengeksekusi `scripts/prestart.mjs` lalu `node index.js --pairing-code`.)

- **Pairing Code (Default):** Masukkan nomor WhatsApp bot pada `PAIRING_NUMBER` di `.env` atau ikuti prompt konsol saat start pertama. Kode pairing kustom default diambil dari `CUSTOM_PAIRING` (8 karakter).
- **Scan QR:** Jika ingin memakai QR code, ubah `global.pairing_code = false;` di `settings.js`.
- **Panel Pterodactyl:** Pastikan *Startup Command* panel diset ke `npm start` atau `node index.js --pairing-code` menggunakan *egg* Node.js standar (`>= 20`).

---

## 6. Backup & Pembaruan Aman

Saat melakukan pembaruan atau migrasi panel, **selalu cadangkan dan jangan menimpa**:

- `session/` — sesi login WhatsApp lokal
- `data/` — database lokal (`database.json` & `startup.log`)
- `.env` — konfigurasi kredensial & environment aktif

Jika terjadi kendala pairing berulang, hentikan bot, hapus isi folder `session/` saja (jangan hapus `data/`), lalu jalankan ulang `npm start` untuk pairing ulang.
