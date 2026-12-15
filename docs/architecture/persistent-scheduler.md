# Persistent Scheduler — Phase 4

## Tujuan

Menambahkan penjadwalan campaign teks dari Communication Center tanpa membuat database engine baru dan tanpa menyentuh lifecycle koneksi Baileys.

## Command owner utama

1. Buat template dan draft:
   - `.comtemplate add pengumuman|Isi pengumuman`
   - `.campaign prepare pengumuman`
2. Buat jadwal setelah memeriksa preview:
   - `.campaign schedule <id> YYYY-MM-DD HH:mm <IANA-Timezone>`
   - Contoh: `.campaign schedule abc123 2026-12-05 18:30 Asia/Jakarta`
3. Kelola jadwal:
   - `.campaign schedules`
   - `.campaign status <id>`
   - `.campaign cancel <id>`
4. Bila campaign berhenti karena restart ketika sudah mulai:
   - `.campaign status <id>`
   - `.campaign resume <id>` setelah owner meninjau status `uncertain`.

## Kebijakan waktu

- Format tanggal/waktu lokal: `YYYY-MM-DD HH:mm`.
- IANA timezone wajib eksplisit. Contoh: `Asia/Jakarta`, `Asia/Singapore`, `UTC`, `Europe/Berlin`.
- Waktu harus minimal 1 menit di masa depan dan maksimal 30 hari.
- Kalender tidak valid, timezone tidak dikenal, serta waktu lokal yang hilang akibat DST ditolak.
- Untuk waktu lokal yang ambigu akibat DST, kemunculan waktu paling awal dipilih dan dicatat sebagai `earlier-occurrence`.
- Scheduler melakukan polling tiap 15 detik; eksekusi dapat terlambat hingga satu interval, dan lebih lama bila bot belum tersambung atau ada campaign lain yang sedang berjalan.

## Persistence model

Data disimpan pada `global.db.database.communicationCenter`:

- `version: 2` — migrasi aditif dari struktur Phase 3.
- `schedules[]` — id, campaignId, status, scheduledAt epoch, timeZone, localDateTime, timestamps, createdBy, dan error terakhir jika ada.
- Campaign terkait menyimpan `status`, recipient snapshot, scheduleId, scheduledAt, scheduledLocalDateTime, dan timeZone.

Maksimal 50 jadwal. Saat batas tercapai, hanya schedule `completed` atau `cancelled` yang boleh diganti otomatis. Schedule aktif/interrupted tidak dibuang.

## Lifecycle dan recovery

`scheduled → running → completed` adalah jalur normal. Owner dapat mengubah jadwal menjadi `cancelled`. Campaign yang sedang berjalan dapat `paused`, `resumed`, atau `cancelled` melalui kontrol Phase 3.

Sebelum worker dipanggil, scheduler menyimpan status schedule/campaign `running`. Bila restart terjadi saat status `running`, recovery mengubahnya menjadi `interrupted`; attempt `pending` diubah menjadi `uncertain`. Attempt tersebut tidak dikirim ulang otomatis. Owner bisa resume dari cursor yang tersimpan; hasil `uncertain` dilewati demi menghindari pesan ganda.

Schedule yang masih `scheduled` saat restart tetap menunggu. Begitu waktu lewat dan main socket terhubung (`global.socket.user` ada serta `sendMessage` tersedia), scheduler memproses schedule due tertua. Jika bot baru tersambung setelah waktu due, campaign akan mulai saat bot tersedia.

## Recipient consent

Penerima disnapshot saat owner menjadwalkan campaign, bukan pada saat eksekusi. Hanya pengguna yang sudah opt-in masuk snapshot; paling banyak 100 penerima. Opt-out dicek ulang per penerima tepat sebelum pengiriman sehingga pencabutan persetujuan tetap berlaku. Opt-in setelah jadwal dibuat tidak ikut dimasukkan.

## Isolasi koneksi

Timer singleton dipasang dari modul plugin dan membaca `global.socket` secara berkala. Timer tidak memanggil atau mengubah socket factory, pairing, auth state, WebSocket options, reconnect, disconnect handling, event listener, Call Engine, startup command, atau konfigurasi Pterodactyl.

## Pengujian

`test/persistent-scheduler.test.js` menguji validasi timezone dan DST, pencatatan schedule, kondisi socket belum siap, checkpoint sebelum worker, serialisasi worker, serta recovery interrupted/uncertain. Pengujian plugin memakai transport mock. Tes ini tidak membuktikan pengiriman WhatsApp live atau jadwal aktual pada panel Pterodactyl.
