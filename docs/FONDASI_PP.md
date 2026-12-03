# Pengoperasian fondasi Proyek Profesional

## Reservasi dan pembayaran

- Slot dikuasai ketika pembuatan pesanan berhasil. Flutter membuat pesanan sebelum
  menampilkan instruksi transfer. Hold pembayaran berlaku 15 menit.
- Status Menunggu Pembayaran yang belum habis, Menunggu Konfirmasi, dan Selesai
  memblokir malam menginap. Selesai tetap berarti pembayaran disetujui, mengikuti
  kontrak lama; bukan indikator tamu sudah checkout.
- Hold habis tidak ikut perhitungan ketersediaan. Status dirapikan menjadi Batal
  saat operasi reservasi/riwayat berikutnya. Bukti yang sudah terkirim menahan slot
  sampai keputusan admin. Penolakan melepas slot.
- Periode menggunakan [checkin, checkout): tamu berikutnya boleh check-in pada
  hari checkout. Tanggal disimpan sebagai date; waktu kedaluwarsa memakai timestamptz.
  Koneksi Prisma menetapkan timezone sesi PostgreSQL ke UTC agar adapter membaca
  instant waktu secara konsisten, termasuk jika timezone server berbeda.
- Alokasi, upload, dan keputusan admin memakai lock unit dalam transaksi READ
  COMMITTED. Idempotency-Key yang sama diserialkan dan mengembalikan ID pesanan
  yang sama; payload berbeda ditolak. Nomor reservasi memakai advisory lock.
- Upload gagal dapat diulang pada pesanan yang sama melalui Detail Pesanan.
  Batas pembayaran tetap berlaku. Pesanan lama tidak dihapus/reset oleh migration.

## Reset password dan pengiriman development

1. POST /api/mobile/auth/forgot-password menerima {email}; payload lama berisi
   password/telepon ditolak. Respons generik berisi challenge_id, tanpa kode.
2. POST /api/mobile/auth/reset-password memerlukan challenge_id, code enam angka,
   dan password_baru sepanjang 8–72 karakter.
3. Kode di-hash, berlaku 10 menit, maksimal lima percobaan dan sekali pakai.
   Permintaan dibatasi tiga per email per 15 menit. Kode baru membatalkan kode lama.
4. Reset menaikkan versi token; JWT lama ditolak. Ganti password dari profil juga
   mengakhiri sesi mobile sehingga pengguna masuk kembali.

PASSWORD_RESET_DELIVERY=file memakai kotak surat lokal di
admin_web/private/dev-mail/<challenge_id>.json. PRIVATE_STORAGE_DIR dapat
mengganti root direktori. Operator pengembangan membaca kode langsung melalui
filesystem; jangan mencetak kode, token, password atau credential ke log/Git/API.
Folder privat tidak disajikan lewat HTTP. Sink file ditolak dengan 503 pada
NODE_ENV=production. Pengirim nyata untuk produksi belum diintegrasikan.

## Bukti privat

- Foto unit/profil tetap publik. Bukti baru berada di private/payments, di luar
  public dan diabaikan Git. Gunakan volume persisten untuk PRIVATE_STORAGE_DIR.
- Metadata mengembalikan /api/mobile/reservations/<id>/bukti-bayar. GET/HEAD
  memerlukan cookie admin atau JWT tamu pemilik. Respons memakai private, no-store.
- Flutter membaca bytes lewat Dio/JWT tanpa cache gambar disk. Cache provider
  mengikuti identitas pengguna, sehingga pergantian akun tidak memakai data lama.
- Proxy Next.js dan contoh Nginx menolak /uploads/payments/* dan /private/*,
  termasuk PNG. Image optimizer hanya mengizinkan uploads/units dan uploads/profiles.
- Trace deployment mengecualikan environment, direktori privat, dan bukti lama.
  Data privat harus disediakan melalui volume runtime, bukan disisipkan ke paket.
- Jangan menambah alias/root Nginx yang mengekspos direktori privat. Nginx nyata
  harus diuji di server deployment; konfigurasi contoh belum membuktikan server aktif.

## Migration tanpa reset database

Migration belum otomatis diterapkan ke database aplikasi lama. Buat backup
database dan berkas upload serta hentikan akses tulis sebelum rollout. Periksa
DATABASE_URL tanpa mencetak nilainya. Jalankan perintah dari admin_web hanya pada
target yang sudah ditinjau. Jangan gunakan migrate reset atau db push.

Untuk database lama dengan enam tabel yang sudah cocok dengan baseline, verifikasi
tipe kolom, indeks dan foreign key terhadap migration baseline, lalu:

```powershell
node node_modules/prisma/build/index.js migrate resolve --applied 20261028000000_baseline
node node_modules/prisma/build/index.js migrate deploy
node node_modules/prisma/build/index.js generate
npm run migrate:private-proofs
```

Jika sudah ada riwayat migration, periksa migrate status lebih dahulu; jangan
menandai ulang secara buta. Untuk database kosong, migrate deploy menerapkan
baseline dan fondasi tanpa resolve. Baseline CREATE TABLE jangan dieksekusi
langsung terhadap tabel lama yang sudah ada.

Migration fondasi menambah tabel/kolom tanpa menghapus data. Pesanan lama Menunggu
Pembayaran mendapat tenggang 15 menit. Konflik reservasi lama tidak dibatalkan
diam-diam; tinjau sebelum deployment. Persetujuan tetap menolak slot yang sudah
disetujui untuk reservasi lain.

Skrip berkas privat menyalin lalu memverifikasi SHA-256 sebelum melepas salinan
publik. Referensi path lama dalam DB tetap didukung endpoint privat; skrip dapat
diulang. Jika verifikasi gagal, berkas asal dipertahankan. Sediakan backup dan
izin filesystem hanya untuk akun layanan. Build dan deploy setelah pemindahan
berkas, serta koordinasikan pembaruan API dan Flutter.

## Pemeriksaan

Web, dari admin_web:

```powershell
npm run lint
node node_modules/typescript/bin/tsc --noEmit --incremental false
npm run test:dev
npm run test:login
npm run test:edge
npm run test:storage
npm run test:integration
npm run build:test
npm run test:production
```

Tes HTTP memakai database lokal sementara bernama wisma_pp_test_* dan memerlukan
CREATEDB. Database buatannya dibersihkan setelah tes. Server memakai port 3108
(development) dan 3107 (production); pastikan kosong. Log/outbox di .tmp/ diabaikan
Git. Jika proses dihentikan paksa, periksa proses anak dan database uji yang
tertinggal; jangan menghapus database lain.

Sejak Tahap 2A, build dan server pengujian memakai `.next-pp-test` agar terpisah
dari server development pengguna. Build aplikasi biasa tetap `npm run build`.
Pemeriksaan harga tambahan memakai `npm run test:pricing`; panduan migration
harga dan uji manual tersedia di [TAHAP_2A_HARGA.md](TAHAP_2A_HARGA.md).
Script `dev` dan `dev:lan` memakai Webpack. Tes `test:dev` memeriksa route login,
autentikasi dan startup/restart dengan argumen script development tersebut.
Tes `test:login` memeriksa form POST dari HTML server, login tanpa JavaScript,
pesan kegagalan sesi dan pembatasan akses. Kasus yang sama dijalankan kembali
dalam `test:production` setelah build.
Tes `test:edge` memakai Edge headless dengan profil sementara, JavaScript aktif/
nonaktif, dan server fixture di IP LAN. Edge harus terpasang agar tiga kasus ini
dijalankan; suite ditandai skip jika tidak tersedia. Tidak ada akses ke profil
Edge biasa atau password admin aplikasi pengguna.

Untuk uji manual login admin: restart web, buka tab baru dengan URL bersih
`http://localhost:3000/login`, lalu coba login biasa dan InPrivate. Jika JavaScript
tidak aktif, fallback POST tetap tersedia; seluruh interaksi dasbor membutuhkan
JavaScript. Pastikan terminal menunjukkan POST `/login` atau POST
`/api/auth/callback/credentials`, tanpa kredensial pada query GET. Jika password
pernah masuk URL/log, ganti melalui menu Akun setelah berhasil login.

Dokumen login memakai Referrer-Policy strict-origin agar submit native tetap
mengirim Origin yang valid. Jangan menerapkan no-referrer pada dokumen form ini:
kebijakan tersebut dapat menghasilkan Origin null dan ditolak Server Actions.
Resource development mengizinkan alamat IPv4 privat milik mesin server lewat
allowedDevOrigins, dihitung ulang saat startup. Gunakan hostname yang sama selama
login (localhost atau IP LAN). Sesudah perubahan konfigurasi, restart server dan
buka tab baru agar dokumen tidak mempertahankan kebijakan header yang lama.

Mobile, dari tamu_mobile:

```powershell
flutter analyze --no-pub
flutter test --no-pub
$env:GRADLE_OPTS='-Dorg.gradle.jvmargs=-Xmx2g -Dorg.gradle.workers.max=2'
flutter build apk --debug --no-pub
```

Batas memori hanya untuk proses build. APK debug bukan paket distribusi; signing
rilis bawaan masih perlu disiapkan terpisah. API_BASE_URL harus berakhir /api.
Emulator Android default memakai http://10.0.2.2:3000/api. Integrasi Midtrans,
RabbitMQ, refund, promo dan fitur lanjutan tidak termasuk tahap ini.

Lanjutan pembayaran otomatis sandbox tersedia pada
[TAHAP_2B_PEMBAYARAN.md](TAHAP_2B_PEMBAYARAN.md). Ia mempertahankan aturan fondasi
di atas; memerlukan migration additive sendiri dan default belum aktif.
