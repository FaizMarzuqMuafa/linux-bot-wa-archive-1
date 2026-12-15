# Toggle Registry 2 Blok (`.on` / `.off`)

Dokumen ini menjadi acuan tunggal bagi pengembang/eksekutor saat menambah atau memodifikasi fitur ON/OFF di **ASTA v2.0.0** agar penomoran, izin akses, dan persistensi tetap konsisten.

## Sumber Kebenaran

- **Registry & Parser:** `src/services/toggle-registry.js`
- **Plugin Handler:** `src/bot/plugins/group/group-on.js` (`commands: ['on', 'aktif', 'ongr', 'off', 'nonaktif', 'offgr']`)
- **Unit Test:** `test/toggle-registry.test.js`

## Pembagian 2 Blok

### Blok 1 — Bot Global (`scope: 'bot'`, Khusus Owner)
Disimpan di `global.db.settings` (atau layanan terkait) dan hanya dapat diubah oleh `isCreator === true` (berlaku di Private Chat maupun Grup).

| Nomor | Key | Label | Catatan Penyimpanan / Side-Effect |
|---:|---|---|---|
| 1 | `autoread` | Auto Read | `db.settings.autoread` (boolean) |
| 2 | `autotyping` | Auto Typing | `db.settings.autotyping` (boolean) |
| 3 | `readsw` | Auto Read SW | `db.settings.readsw` (boolean) |
| 4 | `antidelete` | Anti Delete Pesan | `db.settings.antidelete` (boolean) |
| 5 | `anticall` | Anti Call | `db.settings.anticall` (`true` / `false`) |
| 6 | `autobio` | Auto Bio Uptime | `db.settings.autobio` (boolean) |
| 7 | `autoreactsw` | Auto React SW | `db.settings.autoreactsw` (`'❤️'` default saat ON / `false`) |
| 8 | `audiomenu` | Audio Menu | `db.settings.audiomenu` (boolean, default aktif kecuali `false`) |
| 9 | `isPublic` | Mode Public | `db.settings.isPublic` (boolean) |
| 10 | `notifUpdate` | Notif Update GitHub | `db.settings.notifUpdate` (boolean) |
| 11 | `autobackup` | Auto Backup DB | `db.settings.autoBackup.enabled` + sync `scheduler` |
| 12 | `customreact` | Custom Auto-React | `db.custom_react.enabled` + sync `custom-react.js` |

### Blok 2 — Jaga Grup (`scope: 'group'`, Admin Grup / Owner)
Disimpan di `global.db.groups[chatId]` dan hanya dapat diubah di dalam grup oleh Admin Grup atau Owner.

| Nomor | Key | Label |
|---:|---|---|
| 13 | `welcome` | Welcome Message |
| 14 | `left` | Left Message |
| 15 | `antilink` | Anti Link (Kick) |
| 16 | `antilink2` | Anti Link (Hapus) |
| 17 | `antilinkWa` | Anti Link WA |
| 18 | `antilinkAll` | Anti Link All |
| 19 | `antihidetag` | Anti Hidetag |
| 20 | `antibadword` | Anti Badword |
| 21 | `antiswgc` | Anti SWGC (Hapus) |
| 22 | `antiswgc_kick` | Anti SWGC (Kick) |
| 23 | `antitagsw` | Anti Tag SW (Hapus) |
| 24 | `antitagswkick` | Anti Tag SW (Kick) |
| 25 | `antisticker` | Anti Sticker |
| 26 | `antidocument` | Anti Document |
| 27 | `antivirtex` | Anti Virtex |
| 28 | `antispam` | Anti Spam |
| 29 | `antijudol` | Anti Judol |
| 30 | `antiphising` | Anti Phising |
| 31 | `levelupNotif` | Level Up Notif Grup |
| 32 | `mute` | Mute Grup |

## Format Input Multi-Target

`parseToggleTargets()` mendukung pemanggilan lebih dari satu fitur sekaligus:
- Koma/spasi: `.on 1, 2, 3`, `.off 4, 10, 2`, `.on 1 13 15`
- Rentang angka: `.on 1-5`, `.off 13-18`
- Preset blok: `.on allbot`, `.on allgrup`, `.off allgrup`, `.on all`
- Campuran angka & alias nama: `.on 1, welcome, antilink`

Setelah seluruh token diproses (`applyToggleBatch()`), `group-on.js` memanggil `await database.write(global.db)` **1 kali** jika ada perubahan valid.

## Aturan Menambah Fitur ON/OFF Baru

1. **Jangan menggeser nomor lama:** Tambahkan nomor baru di akhir blok (`13+` hanya jika Blok 2 digeser secara sadar, atau gunakan nomor setelah `32` dengan `scope: 'bot'` / `'group'` — nomor tidak wajib berurutan secara fisik selama unik di `BY_NUM`).
2. **Daftarkan ke `BOT_TOGGLE_ITEMS` atau `GROUP_TOGGLE_ITEMS`** di `src/services/toggle-registry.js` lengkap dengan `num`, `key`, `scope`, `label`, `aliases`, `isEnabled()`, dan `apply()`.
3. **Jaga kompatibilitas test tanpa `node_modules`:** Jika `apply()` perlu memanggil modul core/service yang mengimpor paket npm (seperti `scheduler.js` atau `custom-react.js`), gunakan dynamic `import(...)` di dalam `apply()`, bukan static top-level `import`.
4. **Perbarui dokumen ini** dan jalankan seluruh validasi wajib (`check:syntax`, `audit:commands`, `audit:connection`, `npm test`).
