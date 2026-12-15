# Plugin Registry & Feature Detection

## Tujuan

Registry mengubah hasil pemuatan plugin menjadi inventaris yang dapat diperiksa owner. Registry memisahkan:

- **file ditemukan** — file `.js` yang masuk cakupan scan (helper berawalan `_` tidak didaftarkan);
- **plugin berhasil dimuat** — modul ESM mengekspor `execute(ctx)` dan berhasil dievaluasi;
- **plugin terdaftar** — ada sekurangnya satu command valid;
- **command aktif** — command terdaftar dan tidak ada di `settings.disabledCommands`;
- **sinyal kemampuan** — deklarasi eksplisit dari manifest atau indikasi yang dideteksi dari pola source;
- **dependency** — import yang tertulis statis serta dependency wajib/opsional yang dideklarasikan.

Sinyal hasil inspeksi source bersifat heuristik. Sinyal tersebut bukan bukti bahwa endpoint, API key, layanan pihak ketiga, atau fallback runtime sedang berfungsi.

## Kontrak metadata plugin

Plugin lama tetap kompatibel dengan `name`, `category`, `commands`, dan `execute(ctx)`. Metadata `manifest` bersifat opsional dan dapat ditambahkan bertahap:

```js
export default {
    name: 'contoh',
    category: 'tools',
    manifest: {
        schemaVersion: 1,
        id: 'tools/contoh',
        version: '1.0.0',
        description: 'Deskripsi singkat plugin',
        features: ['message.send', 'network.http'],
        requiredDependencies: ['axios'],
        optionalDependencies: ['sharp']
    },
    commands: ['contoh', 'contohlain', 'cnt'],
    async execute(ctx) {
        // Gunakan pola context yang berlaku pada proyek.
        return false;
    }
};
```

Aturan:

1. `execute` wajib berupa fungsi.
2. `commands` wajib berupa array string jika dideklarasikan. Nama command dinormalisasi menjadi huruf kecil dan harus sesuai pola `^[a-z0-9][a-z0-9_-]{0,63}$`.
3. Command duplikat di plugin yang sama ditolak.
4. `manifest.id` harus stabil dan unik. Jika tidak ditulis, ID otomatis dibentuk dari `kategori/nama-file`.
5. `manifest.schemaVersion` harus integer minimal `1`; `description` maksimal 500 karakter.
6. Plugin baru yang ditambahkan melalui `.addplugin` wajib mempunyai minimal satu command yang terdeteksi dan tidak boleh mengambil command inti atau command milik plugin lain.
7. `features` adalah daftar kemampuan yang dinyatakan maintainer. Kemampuan juga dapat diinferensikan dari source; hasil inferensi diberi penanda `inferred`.
8. `requiredDependencies` dan `optionalDependencies` diperiksa ketersediaannya saat plugin dianalisis. Dependency yang hilang dicatat sebagai diagnostik dan tidak otomatis menonaktifkan plugin lama.

Untuk mempertahankan kompatibilitas, loader lama masih mendukung fallback `case 'command':` ketika ekspor `commands` kosong/tidak ada. Fallback tersebut dicatat sebagai `source-case-fallback` dan tidak dianjurkan untuk plugin baru.

## Status registry

- `ready`: terdaftar dan command aktif, tanpa dependency wajib yang dinyatakan hilang.
- `partial`: sebagian command dalam plugin dinonaktifkan.
- `disabled`: semua command plugin dinonaktifkan.
- `degraded`: satu atau lebih dependency wajib yang dideklarasikan tidak tersedia.
- `unregistered`: modul dimuat tetapi tidak memiliki command yang dapat didaftarkan.

Status ini menjelaskan registry, bukan uptime atau kelayakan endpoint eksternal. Fitur yang memuat dependency secara dinamis hanya dapat dideteksi jika manifest menyatakan dependency atau source mengandung import literal.

## Pendaftaran, reload, dan rollback

`src/core/plugins.js` memuat kandidat ke struktur sementara. Snapshot aktif diganti setelah kandidat tervalidasi. Pada boot pertama, loader tetap dapat mengaktifkan plugin valid yang berhasil dimuat agar error plugin lama tidak menghentikan semua fitur; diagnostik mencatat masalahnya. Setelah snapshot pertama tersedia, error pemuatan, ID duplikat baru, atau konflik command baru membatalkan commit sehingga registry lama tetap digunakan. Konflik legacy yang sudah ada tidak dianggap konflik baru, tetapi tetap terlihat di audit.

Pendaftaran melalui `.addplugin` melakukan:

1. validasi path dan syntax;
2. pemeriksaan `execute`, command, ID, manifest, dependency, command inti, dan benturan command;
3. pemuatan ulang registry;
4. verifikasi bahwa plugin target benar-benar terdaftar;
5. rollback file jika ada tahap validasi yang gagal.

Penghapusan melalui `.delplugin` juga memulihkan file jika registry hasil penghapusan tidak dapat diterapkan. File manager inti dilindungi dari penggantian/penghapusan melalui command ini.

Rollback ini berlaku pada file dan snapshot registry. **Ini bukan sandbox untuk kode plugin.** ESM `import()` tetap mengevaluasi JavaScript di proses Node.js yang sama, sehingga plugin yang berasal dari sumber tidak tepercaya dapat menjalankan kode dengan hak proses bot. Plugin hanya boleh dipasang dari sumber yang dipercaya maintainer.

## Perintah owner

- `.plugininfo` — ringkasan kategori, command, konflik, ID, dan status.
- `.plugininfo <kategori|command|nama-plugin>` — detail plugin yang cocok.
- `.pluginhealth` — ringkasan kesehatan registry dan sinyal kemampuan.
- `.pluginhealth <kategori|plugin|command|feature-id>` — pencarian detail kemampuan/dependency.

Deteksi fitur memiliki dua sumber: deklarasi eksplisit manifest (`declared`) dan heuristik source (`inferred`). Heuristik dapat menghasilkan false-positive/false-negative; status fitur tidak boleh ditafsirkan sebagai bukti bahwa layanan/endpoint eksternal sehat.
- `.addplugin <kategori/nama-file>` — pendaftaran plugin dengan validasi.
- `.reloadplugin` — reload; jika kandidat gagal, snapshot aktif sebelumnya dipertahankan.

Semua kontrol ini tetap hanya tersedia untuk owner utama pada bot utama.

## Analisis source

Jalankan:

```bash
node scripts/analyze-plugin-inventory.js
node scripts/check-command-conflicts.js
node --test test/*.test.js
```

`node scripts/analyze-plugin-inventory.js --write` menyimpan laporan sementara di `tmp/reports/plugin-inventory.md`. Runtime registry tetap menjadi sumber kebenaran untuk command yang dibentuk melalui konstanta atau kode dinamis.
