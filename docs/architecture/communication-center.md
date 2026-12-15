# Communication Center & Campaign Manager

## Scope

Fitur ini merupakan jalur komunikasi baru untuk bot utama. Modul broadcast lama tidak diubah atau dinonaktifkan. Campaign Manager hanya mengirim pesan teks kepada pengguna yang secara eksplisit mendaftarkan diri melalui chat pribadi.

## Perintah pengguna

- `.commsubscribe` — mendaftarkan akun pengirim sebagai penerima informasi.
- `.commsunsubscribe` — berhenti menerima informasi. Status persetujuan disimpan sebagai riwayat aktif/nonaktif.

Kedua perintah hanya bekerja di chat pribadi dengan bot utama. Pengguna mengatur persetujuannya sendiri; owner tidak dapat menambahkan nomor secara manual melalui fitur ini.

## Perintah owner utama

- `.commstatus` — ringkasan template, penerima aktif, draft, kampanye berjalan, dan log.
- `.comtemplate list`
- `.comtemplate add <key>|<isi pesan>`
- `.comtemplate preview <key>`
- `.comtemplate delete <key>`
- `.campaign prepare <key>` — membuat draft dan menampilkan preview tanpa mengirim.
- `.campaign confirm <id>` — konfirmasi eksplisit dan memulai pengiriman segera.
- `.campaign schedule <id> YYYY-MM-DD HH:mm <IANA-Timezone>` — menjadwalkan draft. Ini merupakan persetujuan eksplisit untuk pengiriman di waktu mendatang. Contoh: `.campaign schedule abc123 2026-12-05 18:30 Asia/Jakarta`.
- `.campaign schedules` — daftar jadwal terkini.
- `.campaign status [id]`
- `.campaign list`
- `.campaign pause <id>`
- `.campaign resume <id>`
- `.campaign cancel <id>` — membatalkan draft, jadwal, atau sisa pengiriman yang sedang berlangsung.

Template mendukung placeholder `{{bot}}` dan `{{owner}}`. Panjang pesan maksimal 3.500 karakter. Key template 2–24 karakter.

## Safeguards

- Penerima harus opt-in sendiri; penerima opt-out tidak masuk snapshot kampanye baru.
- Maksimal 100 penerima per kampanye yang dikonfirmasi.
- Audience disnapshot saat konfirmasi; opt-in baru tidak ditambahkan ke kampanye yang sudah dikunci. Opt-out yang dilakukan setelah konfirmasi tetap diperiksa sebelum setiap pengiriman, sehingga penerima yang mencabut persetujuan akan dilewati.
- Delay 2,5 detik per pesan dan jeda 15 detik setiap 10 pesan.
- Satu kampanye berjalan pada satu waktu. Jadwal due akan menunggu sampai worker kampanye lain selesai.
- Pause menghentikan proses sebelum penerima selanjutnya; cancel menghentikan sisa proses.
- Progress dan hasil per penerima disimpan ke `global.db.database.communicationCenter` melalui database writer yang sudah ada. Tidak ada database engine, file storage, atau dependency baru.
- Indeks progres disimpan sebelum setiap network send. Jika proses mati di tengah satu pengiriman, status `pending` diperlakukan sebagai `uncertain` dan tidak dikirim ulang otomatis. Ini mencegah duplikasi, tetapi bisa berarti satu pesan tidak terkirim bila proses mati sebelum WhatsApp menerima pesan.
- Setelah restart, campaign yang sudah `running` tidak dilanjutkan otomatis. Status menjadi `interrupted`; attempt `pending` menjadi `uncertain`, dan owner harus memeriksa status lalu menjalankan `resume` secara eksplisit. Hasil `uncertain` dilewati.
- Riwayat audit dibatasi 300 entri dan daftar kampanye dibatasi 30 entri. Kampanye aktif, paused, dan interrupted tidak dihapus otomatis untuk membuka ruang; owner harus mengakhiri riwayat terminal lama lebih dahulu.

## Persistence and isolation

Data disimpan di properti `database.communicationCenter` dari DB bot utama. Tidak ada perubahan terhadap `src/core/bot.js`, `src/core/message.js`, `src/bot/handlers/command.js`, socket, auth state, reconnect, startup, atau Call Engine.

## Operational notes

Validasi otomatis tidak dapat membuktikan deliverability aktual WhatsApp atau perilaku rate-limit di akun live. Mulai dengan 1–2 pengguna yang sudah opt-in pada instance uji. Periksa status dan log sebelum menggunakan jumlah penerima yang lebih besar. Pesan yang sudah terkirim tidak dapat ditarik kembali.

## Scheduler persisten (Phase 4)

Jadwal disimpan di `global.db.database.communicationCenter.schedules` dan campaign terkait memiliki status `scheduled`. Waktu harus ditulis sebagai `YYYY-MM-DD HH:mm` dengan IANA timezone eksplisit (contoh `Asia/Jakarta`, `Asia/Singapore`, atau `UTC`). Waktu minimal 1 menit dan maksimal 30 hari dari saat dibuat. Waktu lokal yang tidak ada akibat transisi DST ditolak; waktu lokal ambigu memilih kemunculan lebih awal.

Scheduler melakukan polling 15 detik melalui timer tunggal yang diinisialisasi saat plugin dimuat. Ia hanya menggunakan `global.socket` bot utama ketika socket sudah memiliki `user` dan `sendMessage`. Tidak ada perubahan pada event handler, pairing, auth state, reconnect, disconnect handler, socket options, atau startup command. Jika bot belum tersambung saat jadwal jatuh tempo, jadwal tetap `scheduled` dan akan dicoba saat koneksi tersedia.

Saat jadwal mulai dijalankan, status `running` disimpan sebelum worker mulai. Bila proses mati setelah itu, pada tick berikutnya setelah restart campaign ditandai `interrupted`; status attempt `pending` diubah ke `uncertain` dan tidak diulang otomatis. Owner bisa memeriksa `.campaign status <id>` lalu `.campaign resume <id>` setelah memahami kemungkinan satu pesan tidak terkirim. Jadwal yang belum mulai (`scheduled`) dipertahankan dan akan berjalan setelah bot tersambung kembali.

Penerima disnapshot saat jadwal dibuat (maksimal 100). Penerima yang opt-out setelah pembuatan tetap dilewati saat worker mengirim; opt-in baru tidak ditambahkan ke jadwal yang sudah dibuat. Maksimal 50 jadwal disimpan; riwayat `completed`/`cancelled` dapat dibuang untuk memberi ruang, tetapi jadwal aktif/interrupted tidak dihapus otomatis.
