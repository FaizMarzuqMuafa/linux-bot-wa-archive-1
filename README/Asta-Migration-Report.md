# Asta Migration Report — Stage 4 (standarisasi command)

## Scope

- Repository: Pratama-Host/asta
- Branch: main
- Baseline commit (sebelum Stage 4): c1b70b48c8a45b356c594679d2dfd89646fd68ae
- Implementation commit: v2.0.0
- Kontrak: setiap aksi logis mendeklarasikan tepat tiga nama berurutan di `commands` — `[nama fitur (kanonis), alias bahasa Indonesia, singkatan]`.

## Ringkasan perubahan

- Sumber kebenaran standarisasi adalah **berkas fitur itu sendiri**: array `commands` tiap plugin kini berisi tepat tiga nama berurutan per aksi logis (`[kanonis, alias, singkatan]`).
- Runtime cukup membaca ulang triple tersebut (`chunkCommands()` di `src/utils/command-aliases.js`); runtime **tidak** menghitung ulang alias. `buildPluginAliasActions()`/`buildAliasPlan()` hanya dipakai codemod/tooling saat menulis triple.
- Blok `commandAliases` di seluruh berkas fitur **dihapus**; tiga nama terpilih didaftarkan langsung di `commands`.
- `src/core/plugins.js` mendaftarkan setiap nama sebagai command yang dapat di-dispatch (`commandMap`, `activeAliasMap`→kanonis) tanpa menghapus fungsi bersama.
- `resolveCommandAlias()` dipakai di `src/bot/handlers/command.js` sehingga alias/singkatan dipetakan ke command kanonis sebelum pemeriksaan limit/permission/disabled/cooldown/custom-react.
- `scripts/check-command-conflicts.js`, `scripts/audit-command-aliases.js`, dan `scripts/export-command-alias-map.js` membaca triple langsung dari berkas fitur agar apa yang diperiksa = apa yang didaftarkan runtime.
- Unit test prekondisi global `test/command-alias-global.test.js` membaca triple langsung dari berkas fitur.
- `docs/reference/command-aliases.md` dan laporan ini dibangkitkan ulang.

## Perubahan perilaku yang disengaja (BUKAN zero semantic drift)


Standarisasi ini **secara sadar mengubah perilaku pemanggilan nama lama**:

- Sebelumnya satu plugin bebas mendeklarasikan banyak nama (mis. `listlid` memiliki `listlid`, `grouplid`, `alllid`, `periksa-listlid`, `in-listlid`). Setelah standarisasi, setiap aksi logis hanya menyisakan **tepat tiga nama**, mis. `["listlid", "periksa-listlid", "in-listlid"]`.
- Nama lama di luar tiga terpilih **DIHAPUS TOTAL** dan **tidak lagi terdaftar maupun dapat dipanggil** (bukan sekadar disimpan sebagai alias tersembunyi). Memanggil nama lama tersebut kini gagal/tidak dikenali.
- Karena itu, klaim "zero semantic drift" **TIDAK berlaku** untuk aspek penghapusan nama lama ini. Ini keputusan yang disetujui eksplisit (opsi "Hapus total"), dan dilaporkan di sini sebagaimana adanya.
- Yang **tidak** berubah: handler, argumen, izin, cooldown, dan efek samping tiap aksi. Tiga nama yang dipertahankan men-dispatch ke handler yang sama persis seperti nama kanonis aslinya.

## File yang dimodifikasi

- 566 berkas fitur di `src/bot/plugins/**` (triple standar ditulis ke `commands`, blok `commandAliases` dihapus)
- src/utils/command-aliases.js
- src/utils/plugin-inspector.js
- src/core/plugins.js
- src/bot/handlers/command.js
- scripts/check-command-conflicts.js
- scripts/audit-command-aliases.js
- scripts/export-command-alias-map.js
- test/command-aliases.test.js
- test/command-alias-global.test.js
- docs/reference/command-aliases.md (generated)
- Asta-Migration-Report.md (generated)

## Perbandingan baseline vs hasil akhir

| Metrik | Baseline (c1b70b4) | Hasil akhir |
|---|---|---|
| Berkas plugin | 570 | 276 |
| Aksi logis | tidak dilacak | 404 |
| Nama terdaftar (kanonis + alias + singkatan) | 1266 | 1212 |
| Benturan nama global | tidak diperiksa | 0 |

> Catatan: kolom "Nama terdaftar" untuk baseline tidak dihitung ulang dari commit lama pada pipeline ini; angka 1212 adalah total nama yang kini didaftarkan. Perbandingan jumlah nama lama-vs-baru yang presisi dapat diturunkan dari riwayat git (`git show c1b70b4:src/bot/plugins/<berkas>`).

## Dispatch/command yang dipertahankan apa adanya


Catatan transparansi untuk berkas non-literal:

- Berkas tanpa deklarasi command statis (0): - — tidak dibuatkan triple baru; dispatch tetap seperti semula.
- Berkas dengan deklarasi dinamis (0): - — triple hanya diturunkan dari key yang berhasil diekstrak; sisa key dinamis dibiarkan apa adanya.
- Plugin dengan banyak aksi berbeda (mis. suite group/clan/channel/fun/richgame) tetap dipisah per aksi; tiap aksi mendapat triple-nya sendiri.
- Daftar menu/teks bantuan yang di-hardcode (`src/bot/handlers/menu.js`, plugin `menu/*`) dan `knownGeneralCommands` pada `src/services/game.js` sengaja DIPERTAHANKAN APA ADANYA: keduanya menyebut nama command asli yang tetap valid dan men-dispatch identik. Menulis ulang teks ini berisiko mengubah tampilan menu dan heuristik pencocokan jawaban game, jadi tidak diubah dan dilaporkan di sini. Nama standar baru tetap tersedia melalui `getValidCommands()`/`getValidCommandsSet()` dan terdokumentasi di `docs/reference/command-aliases.md`.

## Verifikasi

### Pemeriksaan statis (dijalankan)

- JavaScript syntax check: PASS — SYNTAX CHECK: PASS (412 JavaScript files; Node respects ESM and CommonJS package scopes).
- Command name conflict global (name↔name): PASS — OK: 404 logical actions; 1212 unique names; no name shared between actions.
- Three-name standardization audit: PASS — OK: every logical action declares exactly three unique names, no legacy commandAliases block remains.
- Plugin inventory: PASS — PLUGIN INVENTORY: 276 files, 17 categories, 276 literal-command files, 0 computed-command files, 0 without static command declaration, 0 syntax errors.
- Connection invariants: PASS — CONNECTION / ESM INVARIANT CHECK: PASS

### Unit test (dijalankan)

- `node --test test/*.test.js`: PASS (96 lulus, 0 gagal).
### Runtime test (TIDAK dijalankan)

- Dispatch alias runtime dan koneksi Baileys tidak dijalankan pada pipeline ini: dependency runtime belum terpasang dan bukan pengujian pairing live.
- Karena itu pemetaan nama→handler divalidasi secara statis (audit tiga nama + conflict scan + unit test), bukan melalui eksekusi runtime penuh.

## Batas validasi

- Tidak ada klaim zero semantic drift yang hanya bersandar pada syntax check / unit test; hasil runtime penuh tidak diklaim. Khusus penghapusan nama lama, perubahannya dilaporkan eksplisit di atas.
- Status di atas dihasilkan dengan menjalankan perintah check yang sama seperti pada workflow GitHub Actions; kegagalan salah satu check akan tampil sebagai FAIL dan membuat job CI gagal.
- GitHub Actions run ID: tidak dijalankan di CI (dibangkitkan lokal)
- Full mapping is in docs/reference/command-aliases.md.
