# Produk Wisma Binangkit

<!-- impeccable:product-schema 1 -->

Konteks produk dikonfirmasi pemilik proyek pada 25 November 2026. Dokumen ini
menjadi sumber konteks bersama untuk satu layanan reservasi homestay dengan
web admin dan aplikasi Android tamu. Status implementasi mengacu pada kode dan
dokumentasi proyek; keberhasilan produksi atau uji manual tidak diasumsikan.

## Platform

web

Nilai platform di dokumen root ini berlaku untuk web admin di `admin_web/`.
Pendampingnya adalah aplikasi Flutter untuk Android di `tamu_mobile/`, dengan
konteks platform di [tamu_mobile/PRODUCT.md](tamu_mobile/PRODUCT.md). Keduanya
melayani reservasi yang sama melalui backend di web admin dan PostgreSQL.
Perbedaan kebutuhan antarmuka kedua platform harus dipertahankan. Scaffold
Flutter untuk platform lain tidak membuktikan dukungan atau rilis platform itu.

## Users

- **Pemilik/admin:** mengelola unit, ketersediaan, reservasi, pembayaran manual,
  dan tarif periode melalui web. Prioritasnya adalah kalender yang mudah
  dipahami, status yang jelas, pemeriksaan bukti pembayaran yang praktis, serta
  pengaturan tarif yang mudah digunakan.
- **Tamu Android:** memilih unit dan tanggal, membaca fasilitas/foto dan rincian
  tagihan, mengonfirmasi reservasi, mengikuti instruksi transfer, serta
  memantau atau melanjutkan pesanan. Prioritasnya adalah langkah sederhana,
  informasi yang jelas, dan pemulihan yang dapat dipahami saat proses terganggu.

Belum ada riset atau data yang menetapkan usia, kemampuan digital, kebutuhan
disabilitas, atau segmen pelanggan yang dominan. Karakter homestay keluarga
merupakan arahan produk yang dikonfirmasi, bukan bukti demografi pelanggan.

## Product Purpose

Mendukung reservasi Wisma Binangkit dengan keseimbangan antara kemudahan kerja
admin dan kemudahan tamu menyelesaikan pemesanan. Tamu harus memahami unit,
tanggal, biaya, tindakan berikutnya, dan status pesanan. Admin harus dapat
memahami alokasi unit serta memeriksa pembayaran dengan informasi yang sama.

Keberhasilan produk berarti kedua pihak dapat menyelesaikan tugas tersebut
tanpa kebingungan dan tanpa mengorbankan keandalan reservasi atau privasi.
Target waktu penyelesaian, konversi, dan tolok ukur kuantitatif belum ditentukan.

## Operating Context

- Web admin: Next.js/React, Auth.js, Prisma, dan PostgreSQL. Halaman utama
  mencakup Dasbor, Pemesanan, Unit/Tarif Periode, Keuangan, Pembayaran, dan Akun.
- Android tamu: Flutter, Riverpod, Dio, dan GoRouter; menggunakan API pada
  `admin_web/src/app/api/mobile/`. Bahasa antarmuka adalah Indonesia dan nominal
  berupa Rupiah. Aturan tanggal menggunakan konteks Asia/Jakarta.
- Perjalanan utama tamu: masuk → katalog → detail unit → pilih tanggal → cek
  ketersediaan dan harga → tinjau rincian → setujui → pesanan tercipta → transfer
  manual dan unggah bukti → menunggu pemeriksaan admin → pantau riwayat/detail.
- Pengembangan lokal memakai Windows/VS Code, web development, PostgreSQL, dan
  HP Android fisik melalui USB. Deployment produksi belum diverifikasi dalam
  dokumentasi progres yang tersedia.

## Capabilities and Constraints

### Tersedia pada implementasi saat konteks dicatat

- Akun tamu, login admin, profil, dan reset password dengan pembuktian kode
  sekali pakai. Pengiriman kode development masih melalui berkas privat;
  pengiriman email produksi belum tersedia.
- Katalog dan detail unit, foto, fasilitas, kapasitas, serta tarif dasar.
- Pengaturan tarif periode per unit, status aktif, prioritas, validasi benturan,
  dan simulasi tagihan pada web admin.
- Harga dihitung backend per malam. Flutter menampilkan jumlah malam,
  subtotal dan total pada satu ringkasan sebelum persetujuan. Seluruh rincian
  tanggal/tarif dapat dibuka dan ditutup tanpa mengambil penawaran ulang.
- Bila harga berubah sebelum pesanan dibuat, tamu harus meninjau dan menyetujui
  penawaran baru. Tagihan yang sudah tersimpan tidak mengikuti perubahan tarif.
  Perbandingan malam yang berubah tetap terlihat ketika rincian ditutup.
- Checkout dipilih paling awal sehari setelah check-in. Perubahan check-in yang
  membuat checkout tidak sah mengosongkan checkout dan meminta pemilihan ulang.
  Perubahan tanggal membersihkan penawaran; total menunggu penawaran baru.
- Konfirmasi menjelaskan hold sebelum pembuatan pesanan. Pengingat ringkas setelah
  sapaan katalog memulihkan pesanan dari API akun; beberapa pesanan diarahkan ke
  daftar terkait di Riwayat. Badge Riwayat menghitung pembayaran yang belum lewat
  tenggat. Melanjutkan membuka ID yang sama dengan tenggat backend yang sama.
  Halaman pembayaran memakai satu ringkasan pesanan dan instruksi transfer.
  Pencarian tanggal baru mempertahankan referensi pesanan sebelumnya. Perubahan
  tarif ditandai per tanggal, termasuk bila total akhirnya tetap sama.
- Pembayaran transfer manual, unggah bukti privat, pemeriksaan admin, kalender
  reservasi, riwayat dan detail pesanan, serta pencatatan keuangan pada web.
- Tahap 2B menambahkan Midtrans Snap sandbox melalui browser Android, intent/jalur
  tetap per reservasi, webhook terverifikasi, rekonsiliasi dan monitor pembayaran
  admin. Default belum aktif; credential dan webhook publik diperlukan untuk uji
  sandbox nyata. Pemasukan manual/otomatis dicatat sekali per reservasi; dana yang
  belum dapat mengonfirmasi slot ditandai untuk pemeriksaan. Bukan bukti produksi.
- Penanganan loading, kegagalan, dan pemulihan pesanan tersedia pada implementasi;
  kualitas pengalaman di seluruh kondisi masih perlu dievaluasi.

Fondasi dan Tahap 2A memiliki pengujian otomatis menurut
[PROGRES_PP.md](docs/PROGRES_PP.md). Konfirmasi manual fondasi dan login admin
tercatat terpisah. Keseluruhan uji manual harga Tahap 2A belum dikonfirmasi.
Laporan pengguna tanggal 24 November tentang reset password yang ditolak belum
diikuti konfirmasi keberhasilan ulang pada HP; ini bukan klaim alur sudah pulih.

### Aturan yang harus dipertahankan saat memperbaiki antarmuka

- Backend menentukan harga dan ketersediaan; nominal dari klien tidak dipercaya.
- Malam menginap menggunakan `[checkin, checkout)`; checkout tidak ditagih dan
  boleh menjadi tanggal check-in tamu berikutnya.
- Tanggal awal dan akhir aturan tarif mencakup malam pada kedua batas. Prioritas
  tertinggi menang; aturan aktif berprioritas sama pada unit yang sama tidak
  boleh beririsan. Weekend biasa memakai tarif dasar tanpa aturan khusus aktif.
- Slot baru dikuasai ketika reservasi berhasil dibuat. Hold pembayaran berlangsung
  15 menit. Pemeriksaan penawaran sendiri tidak membuat reservasi atau hold.
- Penguncian unit, alokasi atomik, idempotensi, dan persetujuan ulang perubahan
  harga harus tetap berlaku. Retry tidak boleh menciptakan pesanan ganda.
- Upload gagal harus dapat dilanjutkan pada pesanan yang sama selama masih valid.
- Bukti pembayaran hanya boleh dibaca admin atau tamu pemilik reservasi.
- Pesanan lama mempertahankan total asli. Rincian per malam yang tidak pernah
  disimpan harus dinyatakan tidak tersedia; tidak boleh direkonstruksi sebagai fakta.
- Status `Selesai` pada kontrak yang ada berarti pembayaran disetujui, bukan
  bukti bahwa tamu sudah checkout. Perubahan label harus menjaga makna dan kontrak.
- Pertahankan data lama dengan migration additive bila kelak diperlukan; jangan
  reset database untuk perubahan tampilan. Jangan menampilkan rahasia.

### Rencana dan keputusan yang belum selesai

- Rollout Midtrans produksi/metode di luar VA sandbox, RabbitMQ, refund, perubahan jadwal, kupon/promo, serta
  fitur PP tahap berikutnya berada di luar kemampuan yang diklaim tersedia.
- Pengiriman kode produksi, rollout/deployment produksi, dan verifikasi konfigurasi
  Nginx aktual masih memerlukan pekerjaan atau pembuktian tersendiri.
- Penawaran pembeda terhadap layanan lain, target bisnis terukur, riset pengguna,
  standar aksesibilitas formal, dan dukungan platform selain Android belum disepakati.
- Tiga P1 dan peringkasan pesanan aktif sudah diimplementasikan dan diuji otomatis.
  Katalog tanpa pesanan aktif, Riwayat, teks besar, dan pemulihan sesi diperiksa
  terbatas pada HP. Visual pesanan aktif dan TalkBack masih perlu uji perangkat.
  Dua P2, yaitu rincian tagihan yang dapat dibuka/tutup dan pencegahan checkout
  invalid, telah diimplementasikan serta diuji otomatis. Putaran uji HP gabungan
  P1/P2 tersedia pada panduan UX; cakupan nyata dilaporkan terpisah.

## Brand Commitments

- Nama produk: **Wisma Binangkit**. Karakter layanan adalah homestay keluarga.
- Arah yang dikonfirmasi: bersih, mudah dibaca, ramah, nyaman, dan mudah digunakan.
- Web admin mendahulukan keterbacaan data dan efisiensi kerja; Android tamu
  mendahulukan kenyamanan memilih dan menyelesaikan pemesanan.
- Identitas visual harus konsisten lintas platform sambil menghormati kebutuhan
  interaksi masing-masing. Keputusan hierarki, jarak, warna, dan tipografi
  harus mendukung fungsi dan kebutuhan pengguna.
- Pertahankan aplikasi yang ringan. Animasi/dekorasi dipakai bila membantu
  interaksi; gunakan kembali komponen dan dependency yang sesuai.
- Bahasa antarmuka Indonesia. Gaya bahasa harus membantu memahami tindakan,
  biaya, status, kesalahan, dan cara melanjutkan proses.

Dokumen ini tidak menetapkan palet, jenis huruf, komponen, atau dunia visual baru.

## Evidence on Hand

- Konfirmasi pemilik proyek pada 25 November 2026 tentang cakupan, prioritas,
  karakter homestay keluarga, dan batas perbaikan UI.
- [docs/FONDASI_PP.md](docs/FONDASI_PP.md),
  [docs/TAHAP_2A_HARGA.md](docs/TAHAP_2A_HARGA.md), dan
  [docs/PROGRES_PP.md](docs/PROGRES_PP.md): kebijakan, panduan, serta catatan
  implementasi/pengujian. Catatan ini bukan bukti deployment produksi.
- [docs/TAHAP_2B_PEMBAYARAN.md](docs/TAHAP_2B_PEMBAYARAN.md): pembayaran sandbox,
  status kompatibel, konfigurasi, migration dan batas verifikasi provider nyata.
- `admin_web/tests/` dan `tamu_mobile/test/`: pengujian fondasi, harga, dan login.
- `tamu_mobile/lib/shared/widgets/wisma_brand_mark.dart`: identitas yang sudah
  digunakan. Foto unit merupakan konten operasional yang dikelola admin;
  jangan mengarang fasilitas, foto, ketersediaan, atau nominal tarif sebagai fakta.
- Belum tersedia hasil riset pengguna, testimoni terverifikasi, atau benchmark
  konversi dalam dokumen produk yang ditinjau. Jangan menciptakan klaim tersebut.

## Product Principles

1. **Seimbang untuk kedua peran:** kemudahan tamu dan kejelasan kerja admin sama
   pentingnya; informasi reservasi harus konsisten di kedua platform.
2. **Keputusan berdasarkan informasi:** unit, tanggal, rincian harga, status,
   konsekuensi persetujuan, dan langkah berikutnya harus dapat dipahami.
3. **Keandalan dan privasi tetap berlaku:** perbaikan UX mempertahankan aturan
   bisnis, perlindungan akun/bukti, dan alur reservasi yang telah diuji.
4. **Proses dapat dilanjutkan:** tampilkan keadaan proses, jelaskan kegagalan,
   dan arahkan pemulihan tanpa membuat tamu mengulang pesanan yang sama.
5. **Ringan dan sesuai platform:** utamakan keterbacaan, interaksi yang lazim,
   penggunaan ulang komponen, serta kompleksitas yang sebanding dengan manfaatnya.
