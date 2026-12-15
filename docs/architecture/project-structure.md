# Struktur Proyek dan Batas Pemeliharaan

## Struktur utama

```text
src/
├── bot/
│   ├── handlers/   # implementasi handler command dan menu
│   └── plugins/    # 276 file plugin dalam 17 kategori
├── config/         # identitas tunggal proyek (identity.js)
├── core/           # lifecycle bot, koneksi Baileys v7, database, session, plugin loader
├── games/richgames/# 37 file HTML game interaktif
├── handlers/       # entry point kompatibilitas (command.js)
├── services/       # layanan bersama & scrapers/*.mjs
└── utils/          # fungsi pembantu, registry, scheduler, & validasi env
```

Folder tingkat root lainnya meliputi `README/` (dokumen Markdown utama), `assets/media/`, `data/`, `docs/`, `engines/` (`go-media`, `rust-core`, `python-ai`), `scripts/`, dan `test/`.

## Keputusan pemangkasan fitur

Kategori dan subsistem berat/berisiko berikut telah dihapus sepenuhnya dari codebase ASTA v2.0.0:

- Kategori lama yang dihapus: `anime/`, `cpanel/`, `cloner/`, `jadibot/`, `obfuscator/` (`js-confuser`), `roleplay/`, `rpg/`, `store/`, `vercel/`, serta plugin suara massal (`sound.js`) dan notifikasi level-up otomatis.
- Subsistem **Jadibot/Cloner** dan **Sewa Grup** telah dihilangkan seluruhnya dari handler, dispatcher, dan scheduler.

## Komponen bersama yang dipertahankan

- `src/services/progression.js` hanya menyimpan inisialisasi data pengguna dasar (ekonomi/inventori) yang masih dipakai fitur game, tanpa pemberian XP otomatis pada command dispatcher.
- `global.cpanelEmail.defaultEmail` tetap dipertahankan sebagai properti fallback email profil owner (`src/config/identity.js` / `settings.js`) untuk kompatibilitas pemanggil.
- Infrastruktur **Pterodactyl** sebagai lingkungan hosting/deployment tetap menjadi target runtime utama.

## Kompatibilitas path

`src/core/plugins.js` memuat plugin secara dinamis dari `src/bot/plugins/<kategori>/` menggunakan Native ESM `import()`. ID logis dibentuk stabil dari `<kategori>/<nama-file>`. `src/handlers/command.js` meneruskan pemanggilan ke `src/bot/handlers/command.js`.

## Aturan perubahan selanjutnya

1. Hapus implementasi hanya jika tidak digunakan fitur lain.
2. Sebelum menghapus service, helper, data, atau asset, periksa seluruh pemakai statis maupun dinamis.
3. Pertahankan kontrak 3 nama command unik per aksi logis tanpa blok `commandAliases` lama, lalu sinkronkan `docs/reference/command-aliases.md`.
4. Jalankan `npm run check:syntax`, `npm run audit:commands`, `npm run audit:connection`, dan `npm test` setelah perubahan.
5. Pengujian statis/unit tidak menggantikan uji live pairing, reconnect, database, dan integrasi eksternal.

## Status validasi saat ini (ASTA v2.0.0)

- **17 kategori plugin** aktif dengan **276 file plugin** (ditambah 5 file helper `_*.js`).
- **404 aksi logis** dan **1.212 nama command unik** (tepat 3 nama per aksi, 0 konflik).
- **412 file JavaScript/ESM** lolos `npm run check:syntax` (Native ESM murni, zero-CJS scopes).
- **96 unit test** di `test/*.test.js` lulus 100%.
- **37 file HTML** di `src/games/richgames/` tervalidasi (doctype, viewport, ID DOM unik).
