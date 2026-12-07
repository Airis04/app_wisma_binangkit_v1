# Pembatalan reservasi dan refund manual v1

Catatan ini menjelaskan implementasi v1. Pengaturan kebijakan dan checklist gabungan terbaru tersedia di [penyelesaian Tahap 2](TAHAP_2_PENYELESAIAN.md).

Tamu mengajukan pembatalan sebelum check-in. Tanggal tetap terisi selama pengajuan menunggu keputusan atau ditolak. Persetujuan admin mengubah reservasi menjadi Batal dan langsung melepas tanggal. Admin mengembalikan dana di luar aplikasi, kemudian mencatat hasilnya di **Pembayaran → Pembatalan dan refund**.

## Aktivasi dan pemeriksaan kelayakan

Di web Sandbox yang sama dengan API HP, buka **Kebijakan → Pembatalan dan refund**. Isi parameter, centang **Aktifkan pengajuan pembatalan tamu**, lalu pilih **Simpan keputusan**. Mengisi parameter dengan aktivasi kosong menyimpan revisi nonaktif. Periksa status **Aktif** sebelum membuka ulang Detail Pesanan.

Persentase pembatalan lebih awal yang kosong menutup pengajuan hingga periode mendadak. Isi 0 jika kebijakan menerima pembatalan lebih awal dengan refund Rp0. Periode mendadak dimulai setelah waktu batas yang ditampilkan dalam WIB. Pada waktu check-in terjadwal, pengajuan ditutup. Gagal memuat informasi pembatalan menampilkan tindakan untuk memuat ulang detail.

Setelah pengajuan diterima, Detail Pesanan, Riwayat, dan daftar admin menampilkan **Menunggu persetujuan admin**. Pengajuan Rp0 yang disetujui melepas tanggal tanpa membuat catatan refund. Status **Refund selesai** mengikuti pencatatan pengembalian oleh admin.

## Aturan uji lokal

Aturan ini hanya aktif pada server development dengan pengaturan berikut. Pilih jam check-in uji yang eksplisit. `14:00` di bawah adalah contoh.

```dotenv
RESERVATION_CANCELLATION_TEST_ENABLED=true
RESERVATION_CANCELLATION_TEST_CHECKIN_WIB=14:00
```

- Pengajuan dan persetujuan berlaku **kurang dari 24 jam sebelum check-in**, sampai sebelum waktu check-in. Tepat 24 jam termasuk pembatalan lebih awal dan belum bisa diajukan. Tepat pada waktu check-in atau sesudahnya, pengajuan dan persetujuan ditutup. Server menghitung waktu dan aplikasi menampilkannya dalam WIB.
- Estimasi adalah **50% biaya menginap bersih yang sudah dibayar**, dibulatkan ke bawah ke Rupiah utuh. Contoh tagihan Rp250.000 setelah pelunasan memberi estimasi Rp125.000.
- Pesanan harus terkonfirmasi, dimiliki tamu, serta memiliki pembayaran terverifikasi dan rincian biaya menginap tersimpan yang cocok dengan total dibayar. Bukti transfer yang masih diperiksa, pembayaran pending/kedaluwarsa, pembayaran yang perlu rekonsiliasi, data historis tanpa verifikasi yang bisa ditelusuri, dan pesanan batal tidak memenuhi syarat.
- Sebelum produksi, pemilik perlu menetapkan jam dan pencatatan check-in aktual, batas serta tarif pembatalan lebih awal dan mendadak, komponen yang dapat dikembalikan, serta aturan biaya atau potongan. Backend memeriksa batas check-in terjadwal dan menolak pesanan yang sudah dicatat check-in. Pengajuan baru memerlukan revisi kebijakan aktif di database aplikasi. Pengelola tetap bisa menutup catatan yang sudah diproses.

## Data dan pencatatan

Pengajuan menyimpan alasan tamu, versi aturan, waktu check-in, dasar pembayaran dan biaya menginap, estimasi, serta keputusan admin. Pengajuan dan keputusan memakai penguncian unit yang sama dengan reservasi. Keputusan persetujuan, status Batal, dan catatan refund diproses tersimpan dalam satu transaksi. Admin harus memutuskan sebelum waktu check-in dan kelayakan diperiksa lagi saat persetujuan.

Formulir Android menampilkan estimasi sebelum alasan pembatalan. Untuk refund
lebih dari Rp0, isi nama bank, nomor rekening, dan nama pemilik rekening tujuan.
Untuk refund Rp0, formulir cukup meminta alasan. Jika estimasi berubah sebelum
pengajuan diterima, layar menampilkan nominal terbaru dan menunggu kiriman ulang.

Rekening tersimpan terenkripsi pada pengajuan dan detail tamu hanya menampilkan
empat angka terakhir. Di web admin, pilih **Lihat rekening tujuan** setelah
pengajuan disetujui dan refund masih diproses atau gagal. Pengajuan lama yang
belum mencatat rekening tetap dapat ditinjau. Konfirmasi rekening terlebih dahulu
sebelum mengirim dana untuk pengajuan tersebut.

Satu pembayaran memiliki paling banyak satu catatan refund. Pengembalian gagal dicatat sebagai **Refund gagal** dan dapat ditindaklanjuti. Admin menandai **Refund selesai** setelah uang benar-benar dikirim, dengan referensi dan konfirmasi transfer. Sistem menyimpan nominal, waktu konfirmasi, serta identitas admin. Gunakan referensi transaksi unik dari kanal pengembalian. Periksa catatan bank sebelum mengulangi pengiriman dana yang hasilnya belum pasti.

Pembayaran awal tetap ada di pemasukan berdasarkan tanggal checkout. **Refund Selesai** dilaporkan terpisah berdasarkan tanggal pencatatan selesai dalam WIB dan dikurangi dari laba bersih periode terkait. Pengajuan, refund diproses, dan refund gagal belum masuk total pengembalian dana.

API tamu `GET` dan `POST /api/mobile/reservations/{id}/cancellation` hanya tersedia untuk pemilik pesanan. POST menerima `reason`, `expected_refund` untuk membandingkan estimasi yang dilihat tamu, dan `refund_destination` (berisi `bank_name`, `account_number`, `account_holder`) untuk refund positif. Pertahankan header `Idempotency-Key` saat mengulang permintaan yang sama. Nominal ditentukan dari pembayaran dan tagihan tersimpan. Keputusan, akses rekening penuh, dan pencatatan refund memakai sesi admin aktif.

Migration `20261203000000_manual_refunds` menambahkan tabel pengajuan dan refund beserta constraint. Sebelum penerapan pada database aplikasi, buat cadangan PostgreSQL dan verifikasi `DATABASE_URL` menunjuk ke database yang benar. Dari `admin_web`, jalankan `npx prisma migrate deploy`, kemudian `npx prisma generate` dan restart backend. Migration tidak mengubah baris pembayaran atau reservasi lama. Saat menonaktifkan rollout, matikan aktivasi pengajuan dan pertahankan tabel audit agar catatan serta laporan tetap bisa dibaca.

Migration `20261204010000_refund_destinations` menambah tabel tujuan rekening.
Terapkan backend dan migration sebelum membagikan APK formulir baru. Gunakan
`REFUND_DESTINATION_KEY` yang stabil untuk enkripsi rekening. Jika kosong,
backend menggunakan rahasia autentikasi dengan urutan `AUTH_SECRET`,
`NEXTAUTH_SECRET`, lalu `MOBILE_JWT_SECRET`. Simpan cadangan rahasia yang dipakai
bersama prosedur pemulihan database. Penggantian rahasia tersebut memerlukan
migrasi enkripsi agar rekening yang sudah tercatat tetap bisa dibuka.

Jika Detail Pesanan menampilkan **Informasi pembatalan belum dapat dimuat**
setelah pembaruan formulir, periksa tabel `cancellation_refund_destinations`
pada database yang dipakai API dan muat ulang proses web setelah Prisma dibuat
ulang. Menutup skrip Sandbox menghapus database sesi itu. Jika pesanan uji
masih diperlukan, pertahankan sesi dan muat ulang proses web saja.

## Pemeriksaan otomatis

Dari `admin_web`, jalankan suite berikut secara bergantian. Keduanya membuat database PostgreSQL sementara. Atur Finish URL lokal untuk mencegah suite mengambil tujuan dari konfigurasi server development utama.

```powershell
$env:WISMA_TEST_DIST_DIR = '.tmp/next-refunds-test'
$env:MIDTRANS_FINISH_URL = 'http://127.0.0.1:3113/api/payments/midtrans/return'
npm run test:cancellations

$env:WISMA_TEST_DIST_DIR = '.tmp/next-refund-payment-regression'
$env:MIDTRANS_FINISH_URL = 'http://127.0.0.1:3108/api/payments/midtrans/return'
npm run test:payments
```

Dari `tamu_mobile`, jalankan `flutter analyze --no-pub` dan `flutter test --no-pub`.

## Uji manual di HP Android dan web admin

1. Buka PowerShell di `admin_web` lalu jalankan perintah berikut. Jika jam yang dipilih sudah lewat hari ini, pilih check-in besok selama jaraknya kurang dari 24 jam. Sesi memakai database sementara dan akun uji dari berkas lokal yang lokasinya ditampilkan di terminal.

   ```powershell
   $env:RESERVATION_CANCELLATION_TEST_ENABLED = 'true'
   $env:RESERVATION_CANCELLATION_TEST_CHECKIN_WIB = '14:00'
   npm run sandbox:local
   ```

2. Sambungkan HP melalui USB. Di terminal kedua, arahkan port API Android 3000 ke server uji di komputer. Buka `http://127.0.0.1:3109/login` di komputer dengan akun admin uji. Login di HP dengan akun tamu uji.

   ```powershell
   adb reverse tcp:3000 tcp:3109
   cd C:\app_wisma_binangkit\tamu_mobile
   flutter run --no-pub -d R9RYB01GAKT --dart-define=API_BASE_URL=http://127.0.0.1:3000/api
   ```

3. Buat pesanan uji, unggah bukti transfer uji, dan periksa bahwa **Ajukan Pembatalan** belum tampil. Setujui bukti di web admin. Buka ulang Detail Pesanan dan pilih **Ajukan Pembatalan**. Cocokkan nomor, periode menginap, nominal dibayar, estimasi 50%, dan batas WIB. Isi alasan dan rekening tujuan sintetis, lalu kirim. Periksa **Menunggu persetujuan admin** dan empat angka terakhir rekening. Tanggal pesanan masih terisi.
4. Dari **Pembayaran → Pembatalan dan refund**, coba tolak dengan alasan. Periksa alasan di HP dan pastikan tanggal masih terisi. Ajukan lagi dengan alasan baru dan setujui sebelum waktu check-in. Pastikan tanggal kembali tersedia, dan tamu melihat **Batal** serta **Refund diproses** untuk nomor pesanan yang sama. Gunakan **Lihat rekening tujuan** dan cocokkan bank, nama pemilik, serta nomor rekening uji.
5. Pilih **Catat kegagalan** dan periksa **Refund gagal** di HP. Untuk simulasi lokal, masukkan referensi uji unik dan pilih **Tandai refund selesai**. Periksa status di Detail dan Riwayat. Di Dasbor, cocokkan **Refund Selesai** pada tanggal pencatatan dan **Pemasukan Periode** pada periode checkout. Memuat ulang halaman tidak menggandakan nominal.
6. Setelah sesi selesai, tekan Ctrl+C di terminal sandbox untuk menutup sesi sementara. Jika server development utama biasanya dipakai pada port 3000, kembalikan pemetaan HP dengan `adb reverse tcp:3000 tcp:3000`.

Langkah di atas memakai transfer manual dan data simulasi. Untuk menguji kelayakan setelah pembayaran Midtrans, gunakan prosedur [Tahap 2B Sandbox](TAHAP_2B_PEMBAYARAN.md) dengan jam serta flag uji yang sama. Pencatatan refund tetap melalui web admin.
