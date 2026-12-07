# Perubahan jadwal reservasi v1

Catatan ini menjelaskan implementasi v1. Pengaturan revisi kebijakan, pengembalian selisih, dan checklist terbaru tersedia di [penyelesaian Tahap 2](TAHAP_2_PENYELESAIAN.md).

Tamu membuka **Riwayat → Detail Pesanan → Ajukan perubahan jadwal**. Backend memeriksa pembayaran terverifikasi, pemilik pesanan, tanggal, unit, dan ketersediaan. Penawaran menampilkan jadwal serta total lama dan baru. Check-out tetap eksklusif. Malam yang sudah dipesan tamu pada reservasi yang sama dikecualikan dari pemeriksaan bentrok. Semua reservasi dan penahanan aktif lain tetap diperiksa.

Admin membuka **Pemesanan → Perubahan jadwal**. Selama pengajuan ditinjau, kalender dan pesanan masih mengikuti jadwal lama. Pengajuan pembatalan dan perubahan jadwal saling menunggu penyelesaian karena keduanya memakai penguncian unit yang sama.

## Keputusan dan pembayaran

| Kondisi | Perilaku |
| --- | --- |
| Harga sama | Persetujuan memindahkan tanggal dengan ID yang sama dalam satu transaksi. Irisan malam tetap dipesan dan malam lama di luar jadwal baru dilepas. |
| Harga naik | Persetujuan mengunci harga dan menahan tanggal baru selama 15 menit. Contoh Rp250.000 menjadi Rp350.000 menghasilkan tagihan Midtrans Sandbox Rp100.000. Jadwal dipindah setelah backend memverifikasi pembayaran dan memastikan slot masih sah. |
| Harga turun | Admin melihat selisih dan dapat meninjau atau menolak. Persetujuan menunggu kebijakan pemilik tentang pengembalian selisih. Perkiraan selisih belum menjadi kewajiban pengembalian. Aturan refund pembatalan tidak digunakan untuk perubahan jadwal. |
| Tarif berubah | Jika tarif berubah saat pengajuan dikirim, tamu menerima penawaran terbaru. Jika tarif berubah saat admin meninjau, pengajuan masuk **Konfirmasi harga baru**. Tamu harus menyetujui tarif baru dan admin meninjau ulang sebelum jadwal atau tagihan berubah. Perubahan tarif per malam dipertimbangkan meskipun total sama. |
| Ditolak, gagal, atau lewat tenggat | Sistem melepas penahanan tanggal baru dan mempertahankan jadwal lama. |
| Dana terverifikasi setelah pelepasan hold | Dana dicatat dengan status **Pembayaran selisih perlu diperiksa**. Admin melihat referensinya di daftar pengajuan. Jadwal lama dan pesanan tamu lain dipertahankan. |

Status pengajuan tersimpan berupa `PENDING`, `REQUOTE`, `AWAITING_PAYMENT`, `APPLIED`, `REJECTED`, `FAILED`, dan `EXPIRED`. Bukti penerimaan dan kebutuhan pemeriksaan pembayaran selisih memiliki kolom tersendiri. Kalender menampilkan jadwal terkonfirmasi dengan pita merah dan penahanan tanggal baru dengan pita kuning.

Satu pengajuan aktif diperbolehkan, dengan batas sementara satu perubahan yang berhasil diterapkan per reservasi. Percobaan yang ditolak, gagal, atau kedaluwarsa dapat diajukan lagi selama pesanan memenuhi syarat. Referensi Midtrans `WS-…` dan tenggat melekat pada pengajuan. Sistem memulihkan referensi tersebut saat permintaan diulang. Webhook memverifikasi signature dan mengambil status kanonik dari Midtrans. Redirect browser memicu pemuatan ulang data backend.

Snapshot tanggal dan harga lama serta baru disimpan di `schedule_changes`. Pembayaran awal tetap menjadi transaksi sumber. Ledger menambahkan nominal selisih yang terverifikasi tepat sekali, termasuk dana terlambat yang perlu diperiksa, berdasarkan periode checkout reservasi. Untuk pembatalan yang memenuhi syarat sesudah perubahan diterapkan, dasar refund memeriksa pembayaran awal dan selisih terverifikasi. Dana terlambat pada pengajuan yang gagal pindah tetap tercatat untuk rekonsiliasi.

## Konfigurasi dan kebijakan pemilik

Fitur mati secara default. Pengaktifan membutuhkan `RESERVATION_SCHEDULE_ENABLED=true` dan jam resmi dalam `RESERVATION_SCHEDULE_CHECKIN_WIB` berformat `HH:mm`. Versi uji memperbolehkan tindakan sebelum jam check-in pada jadwal lama dan baru. Tepat pada jam check-in sudah tertutup. Persetujuan yang memerlukan selisih hanya dapat diterbitkan bila 15 menit penahanan masih berada sebelum kedua batas itu.

Pemilik perlu menetapkan jam dan sumber data check-in aktual, batas pengajuan dan persetujuan, berapa kali perubahan dibolehkan, serta kebijakan biaya atau pengembalian untuk harga lebih rendah. Sistem memakai jadwal sebagai batas sampai pencatatan kedatangan tersedia. Aktifkan di produksi setelah kebijakan tersebut serta jalur pembayaran produksi siap. Integrasi pembayaran selisih saat ini memakai Sandbox yang sudah tersedia.

Migration additive `20261203010000_schedule_changes` menambah tabel serta constraint. Terapkan setelah migration pembatalan/refund. Sebelum penerapan pada database aplikasi, buat cadangan, periksa target PostgreSQL, dan jalankan `npx prisma migrate deploy` serta `npx prisma generate` dari `admin_web`. Selesaikan tagihan aktif sebelum mematikan flag atau mengubah jam check-in. Dana yang masuk ketika jadwal sudah tidak dapat dipindahkan akan ditandai untuk pemeriksaan admin.

Jalankan `npm run test:schedules` dari `admin_web` untuk skenario otomatis dengan database PostgreSQL sementara dan provider tiruan. Tetapkan `MIDTRANS_FINISH_URL=http://127.0.0.1:3114/api/payments/midtrans/return` pada terminal pengujian. Gunakan `WISMA_TEST_DIST_DIR=.tmp/next-schedule-tests` bila server development biasa sedang berjalan.

## Putaran uji manual gabungan di HP dan web admin

Lakukan putaran ini setelah APK terbaru siap. Gunakan database dan akun sintetis dari sesi Sandbox. Catat nomor reservasi, status Android dan admin, kondisi kalender, dan referensi pembayaran selisih pada tiap skenario. Hasil uji perangkat masih menunggu pelaksanaan.

1. Dari PowerShell di `admin_web`, atur jam check-in uji yang sesuai dengan waktu pelaksanaan. Contoh berikut memakai pukul 14.00 WIB. Gunakan `sandbox:midtrans` untuk putaran yang memakai simulator Midtrans dan `sandbox:local` untuk latihan alur tanpa provider nyata.

   ```powershell
   $env:RESERVATION_SCHEDULE_ENABLED = 'true'
   $env:RESERVATION_SCHEDULE_CHECKIN_WIB = '14:00'
   $env:RESERVATION_CANCELLATION_TEST_ENABLED = 'true'
   $env:RESERVATION_CANCELLATION_TEST_CHECKIN_WIB = '14:00'
   npm run sandbox:midtrans
   ```

2. Login di `http://127.0.0.1:3109/login` dan HP dengan akun dari berkas privat sesi. Petakan API HP melalui `adb reverse tcp:3000 tcp:3109`. Gunakan APK debug dengan `API_BASE_URL=http://127.0.0.1:3000/api`. Untuk webhook dan Finish URL, ikuti [panduan Midtrans Sandbox](TAHAP_2B_PEMBAYARAN.md).
3. **Pembatalan dan refund.** Pada reservasi uji dengan pembayaran terverifikasi dan check-in kurang dari 24 jam, ajukan pembatalan. Tolak sekali dan periksa alasan di Riwayat serta tanggal yang masih terisi. Ajukan lagi, setujui, lalu periksa kalender dan **Refund diproses**. Simulasikan kegagalan dan penyelesaian refund. Cocokkan catatan terpisah di Dasbor. [Panduan refund lengkap](PEMBATALAN_REFUND_V1.md)
4. **Perubahan harga sama.** Pada reservasi lain, pilih tanggal bentrok milik pesanan lain dan periksa pesan gagal. Pilih jadwal baru yang beririsan dengan malam sendiri dan memiliki total sama. Setelah admin menyetujui, cocokkan nomor pesanan, tanggal dan harga di Detail/Riwayat, lalu pastikan malam lama di luar jadwal baru tersedia kembali.
5. **Perubahan harga naik.** Gunakan tarif periode Rp350.000 untuk tanggal baru dan Rp250.000 untuk jadwal awal, masing-masing satu malam. Setelah persetujuan admin, kalender menunjukkan jadwal lama terkonfirmasi dan tanggal baru ditahan. Buka **Bayar selisih dengan Midtrans**, pastikan tagihan Rp100.000, lalu bayar lewat simulator. Periksa Notification Log, kembali ke aplikasi, dan cocokkan ID yang sama, **Jadwal diperbarui**, tanggal yang baru, serta jumlah di Dasbor. Muat ulang sebelum pembayaran untuk memeriksa tenggat tetap sama.
6. **Pengecualian.** Ubah tarif sesudah penawaran pertama dan periksa permintaan persetujuan ulang. Coba usulan lebih murah dan periksa bahwa status mengarahkan ke tinjauan admin. Untuk satu pesanan lain, biarkan tagihan habis tanpa dibayar. Pastikan pita kuning hilang, tanggal lama tetap terisi, dan tombol bayar selisih hilang setelah refresh. Coba ajukan pembatalan selama satu pengajuan perubahan masih aktif untuk memeriksa penolakan.
