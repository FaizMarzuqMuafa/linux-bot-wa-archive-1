# Contributing to ASTA

Terima kasih telah membantu pengembangan ASTA.

## Prinsip utama

1. Pertahankan kompatibilitas fitur existing kecuali perubahan perilaku memang direncanakan dan didokumentasikan.
2. Jangan mengubah jalur Pterodactyl → Node.js → Baileys → WhatsApp tanpa persetujuan maintainer dan bukti uji runtime.
3. Hindari dependency baru jika kebutuhan dapat dipenuhi oleh modul bawaan atau dependency yang sudah tersedia.
4. Command baru harus memiliki nama, kategori, deskripsi, contoh penggunaan, dan alias yang tidak ambigu.
5. Pesan pengguna menggunakan bahasa Indonesia yang jelas, konsisten, dan menjelaskan tindakan berikutnya.
6. Jangan menghapus atribusi source Komunikasi atau lisensi pihak ketiga.

## Pemeriksaan sebelum pull request

```bash
node scripts/verify-connection-invariants.js
node scripts/check-command-conflicts.js
```

Lakukan pemeriksaan sintaks pada semua file JavaScript yang berubah. Untuk perubahan plugin, sertakan contoh command, hak akses yang diperlukan, dan skenario gagal. Untuk perubahan koneksi, lampirkan log uji pairing/session/reconnect pada environment yang sama dengan panel target.

## Format perubahan

- Jelaskan tujuan perubahan.
- Sebutkan file dan perilaku yang terdampak.
- Cantumkan hasil test yang benar-benar dijalankan.
- Jangan menyatakan fitur sudah diuji runtime bila hanya lolos pemeriksaan sintaks.
