# UX reservasi Android: P1, P2, dan pesanan aktif

Diperbarui 27 November 2026. Tiga P1 diimplementasikan 25 November; pengingat
ringkas dan dua P2 diselesaikan 26 November. Konteks produk:
[PRODUCT.md](../PRODUCT.md) dan [Android](../tamu_mobile/PRODUCT.md).

## Perilaku saat ini

### Navigasi detail pesanan

Detail pesanan berada pada root Navigator sehingga dapat dibuka dari katalog,
Riwayat maupun formulir Pesan Unit tanpa menumpuk ShellRoute yang sama. Detail
tampil penuh dengan Back; tab tersedia kembali setelah Back. Formulir/daftar
asal dipertahankan, ID dan tenggat tetap. Router tidak dibuat ulang oleh update
profil; logout/login tetap memperbarui redirect. Reproduksi assertion, regresi
dan uji HP ada pada [PERBAIKAN_NAVIGASI_ANDROID.md](PERBAIKAN_NAVIGASI_ANDROID.md).

### Lanjutan pembayaran Tahap 2B

P1/P2 dan pengingat ringkas tetap dipertahankan. Bila Midtrans sandbox diaktifkan
serta dikonfigurasi, Kelola pembayaran membuka detail ID yang sama untuk memilih
manual atau otomatis. Jalur yang tersimpan tidak ditukar saat hasil belum pasti.
Snap dibuka melalui browser; kembali/resume membaca status backend, bukan
parameter redirect. Lunas/review tidak menawarkan pembayaran ulang.

Flag otomatis default false; uji manual P1 di bawah tetap berlaku pada jalur
manual. Untuk kombinasi pembayaran otomatis, setup isolasi, webhook internet,
simulator VA dan batas bukti perangkat, ikuti
[TAHAP_2B_PEMBAYARAN.md](TAHAP_2B_PEMBAYARAN.md).

### Katalog dan Riwayat

- Pengingat berada setelah sapaan, sebelum daftar unit; tidak bergantung pada
  keberhasilan API unit. Tanpa pesanan aktif tidak ada panel atau ruang khusus.
- Satu Menunggu Pembayaran dengan tenggat backend yang belum lewat menampilkan
  **Pembayaran belum selesai**, nama unit, batas WIB, dan **Lanjutkan**.
  Tindakan membuka `/riwayat/<id>` untuk ID yang sama, tanpa membuat reservasi.
- Satu Menunggu Konfirmasi menampilkan **Bukti sedang diperiksa** dan
  **Lihat detail**, tanpa tenggat pembayaran atau ajakan membayar.
- Beberapa pesanan yang perlu perhatian dirangkum menjadi jumlah dan
  **Buka Riwayat** menuju `/riwayat?filter=aktif`. Daftar terkait memuat pembayaran
  yang masih berlaku serta bukti yang sedang diperiksa. Seluruh pesanan tetap
  tersedia lewat navigasi Riwayat atau **Lihat semua riwayat**.
- Badge Material di ikon Riwayat hanya menghitung Menunggu Pembayaran dengan
  tenggat sah yang belum lewat; Menunggu Konfirmasi tidak dihitung sebagai
  pembayaran tertunda. Cache akun sebelumnya disembunyikan saat akun berganti.
- Pada daftar Riwayat, pembayaran yang masih berlaku memakai **Lanjutkan
  pembayaran**. Status lain memakai **Lihat detail**. Review memakai teks
  **Bukti sedang diperiksa**; hold lewat tidak menawarkan pembayaran aktif.

### Pesan Unit dan melanjutkan pesanan

1. Sebelum **Konfirmasi reservasi**, tamu diberi tahu bahwa tindakan membuat
   pesanan dan menahan unit 15 menit untuk pembayaran/pengiriman bukti.
2. Sesudah berhasil, satu ringkasan memuat nama unit, tanggal, jumlah malam,
   nomor pesanan, status, subtotal tersimpan bila tersedia, total, dan tenggat
   backend dalam WIB. Rincian per malam dapat dibuka/tutup tanpa total ganda.
3. Instruksi transfer dan rekening mengikuti pengaturan backend, dilanjutkan
   unggah bukti. Detail pesanan juga menyediakan instruksi dan unggah selama
   masih sah. Review/hold lewat tidak menawarkan unggah atau transfer ulang.
4. Tidak ada panel global seluruh pesanan pada halaman Pesan Unit. **Cari tanggal
   lain** mempertahankan satu pengingat pesanan sebelumnya dan kalimat
   “Pencarian tanggal lain tidak mengubah pesanan sebelumnya.”
5. Bila tanggal pilihan cocok dengan pesanan aktif yang dikenali dari API akun,
   tamu diarahkan melanjutkan ID tersebut; tombol membuat pesanan baru tidak
   ditawarkan untuk pilihan itu.
6. Respons konfirmasi terputus tetap dipulihkan melalui daftar API. Membuka
   kembali aplikasi, detail, atau pengingat tidak menghitung tenggat baru.

Hold lewat disaring dari ajakan pembayaran berdasarkan tenggat backend. Penyaringan
ini tidak menulis status, membatalkan, menghapus, atau memperpanjang pesanan.
Status backend tetap berwenang; UI tidak memulihkan hold baru.

### Harga berubah

Pemberitahuan berada sebelum rincian terbaru dan tombol persetujuan. Tarif lama
dan terbaru dipasangkan menurut tanggal, termasuk ketika total tetap sama.
Pengiriman ulang menunggu persetujuan eksplisit serta mempertahankan mekanisme
quote/idempotency key P1. Tidak ada konfirmasi otomatis.

### P2: rincian tarif per malam

Ringkasan tanggal, jumlah malam, subtotal, dan total berada sebelum konfirmasi.
Kartu status ketersediaan dan rincian tidak mengulang nominal ringkasan.
“Lihat rincian tarif per malam” membuka seluruh malam; “Sembunyikan rincian tarif
per malam” menutupnya. Keduanya hanya mengubah state tampilan Material ExpansionTile,
tanpa membuat reservasi, mengubah quote, atau mengambil data ulang.

Jika harga berubah, pemberitahuan P1 dan perbandingan tanggal/tarif lama/terbaru
berada di luar bagian tertutup. Menutup rincian tidak menyembunyikan perbandingan
itu. Daftar lengkap di dalam rincian menampilkan seluruh tanggal dan tarif terbaru;
checkout tidak ditagih. Persetujuan kedua tetap eksplisit meskipun total sama.
Riwayat dan detail memakai komponen bersama; pesanan lama tanpa snapshot tetap
menjelaskan keterbatasan rincian tanpa mengarang tarif historis.

### P2: checkout sah dan penawaran terbaru

Pilih check-in terlebih dahulu, lalu checkout mulai hari berikutnya. Checkout
tidak otomatis dipilih. Date picker dan input manual menolak tanggal yang sama
atau sebelum check-in. Batas tanggal menggunakan DateUtils; perhitungan malam
tetap memakai selisih tanggal UTC yang sudah ada.

Bila check-in berubah sehingga checkout lama tidak sah, checkout dikosongkan dan
teks “Check-in berubah. Pilih kembali tanggal check-out.” tampil sebagai live region.
Checkout yang masih sah tetap dipakai. Perubahan tanggal membersihkan quote,
persetujuan harga, serta rincian lama; total dan konfirmasi baru tersedia setelah
tanggal sah dan penawaran terbaru berhasil. Gagal mengambil penawaran tidak
memunculkan kembali nominal/konfirmasi lama. Memilih ulang tanggal yang sama atau
membatalkan date picker mempertahankan pilihan dan quote yang tidak berubah.

Tidak ada pemblokiran checkout sebagai malam terisi: check-in pesanan berikutnya
tetap boleh sama dengan checkout pesanan sebelumnya, berdasarkan backend yang
tidak diubah. Checkout terakhir mencakup hari sesudah check-in terakhir pada
kalender; maksimum pilihan tidak melebihi batas backend 366 malam.

### Refresh dan aksesibilitas

Satu `ReservationRefreshScope` melakukan polling setiap 10 detik saat aplikasi
foreground dan akun login. Daftar pesanan serta data rute yang sedang dibuka
diperbarui; permintaan yang belum selesai tidak ditumpuk. Resume dan kembali
dari detail memicu pembaruan menggunakan provider yang sama. Tidak ada timer
polling per kartu/halaman. Satu timer bersama pada provider mengikuti tenggat
pembayaran terdekat; timer ini hanya memperbarui kelayakan tindakan UI.

Hasil sebelumnya, termasuk daftar kosong, tetap dipakai selama refresh. Kegagalan
jaringan latar belakang tidak mengganti katalog dengan loading besar. Riwayat
menawarkan muat ulang jika pemuatan awal gagal. Tinggi pengingat mengikuti teks,
tindakan minimum 48 dp, dan susunan berubah menjadi vertikal pada teks besar.
Label semantics tindakan menyebut ID; badge menyebut jumlah pembayaran.

## Lokasi implementasi

| Lokasi di tamu_mobile | Tanggung jawab |
|---|---|
| `lib/features/reservasi/data/reservation_inbox.dart` | Feed sesuai akun, filter tenggat, hitungan badge, satu timer tenggat |
| `lib/features/reservasi/presentation/active_reservations_panel.dart` | Pengingat katalog/sebelumnya, pembuka ID sama, badge, ringkasan pembayaran |
| `lib/features/reservasi/presentation/reservation_refresh.dart` dan `lib/app.dart` | Satu refresh foreground dan resume |
| `lib/features/reservasi/presentation/payment_instructions.dart` | Instruksi rekening bersama; nomor rekening dapat disalin |
| `lib/features/reservasi/presentation/reservasi_page.dart` | Penawaran terpisah dari pesanan, ringkasan pembayaran, perubahan harga |
| `lib/features/katalog/presentation/katalog_page.dart` dan `detail_unit_page.dart` | Pengingat setelah sapaan, konten tetap saat refresh |
| `lib/features/riwayat/presentation/` dan `lib/config/router.dart` | Daftar terkait, tindakan sesuai status, detail, badge navigasi |
| `lib/shared/widgets/price_breakdown_card.dart` | Buka/tutup rincian; perbandingan tarif selalu terlihat; opsi tanpa total ganda/embedded |
| `test/reservation_flow_test.dart` dan `test/pricing_test.dart` | Regresi alur P1 dan tampilan pesanan |

Tidak ada migration, dependency baru, atau perubahan backend/database. Hold,
locking, idempotensi, snapshot harga, checkout eksklusif, pemulihan upload, dan
otorisasi bukti tetap menggunakan layanan fondasi/Tahap 2A.

## Hasil pemeriksaan 26 November 2026

- `flutter analyze --no-pub`: tidak ada issue.
- `flutter test --no-pub --reporter expanded`: **45/45 lulus**.
- Sepuluh kasus P2 baru mencakup rincian 1/60 malam, lebar 320/teks 200%, toggle
  tanpa API/create, batas checkout/input manual, check-in berubah, penawaran
  gagal, dan total berubah. Regresi total tetap menguji perbandingan setelah
  rincian ditutup kembali. Satu tes lama menunggu gulir selesai sebelum tap.
- Sebelas kasus pengingat yang sudah ada mencakup satu/beberapa, ID sama tanpa create,
  review tanpa pembayaran, hold lewat, timer tenggat, badge berganti akun,
  polling tunggal, API unit gagal, lebar 320/teks 200%, tanggal cocok, dan
  kegagalan refresh. Regresi nol pesanan, navigasi kembali, rekonstruksi sesi,
  respons create terputus, akses bukti privat, dan perubahan harga P1 tetap lulus.
- Label semantics dan panduan target sentuh Android diperiksa dengan widget test;
  ini belum membuktikan urutan ucapan TalkBack di perangkat.
- APK debug berhasil dibangun dengan API `http://127.0.0.1:3000/api`.
  Lokasi: `tamu_mobile/build/app/outputs/flutter-apk/app-debug.apk`.
- Pemeriksaan P2 pada Samsung SM A075F/Android 16 memakai APK terbaru dan
  penawaran nyata 20–23 Desember 2026. Checkout awal nonaktif, minimum checkout
  21 Desember, ringkasan tiga malam, buka/tutup rincian 20–22 Desember, dan teks
  200% diperiksa. Mengubah check-in ke 23 Desember mengosongkan checkout lama,
  menghapus penawaran, menonaktifkan cek ketersediaan, dan menampilkan petunjuk.
  Tidak ditekan konfirmasi reservasi. Back dari detail pesanan/katalog/unit/
  reservasi juga diperiksa. Pengingat/detail review dari data yang sudah ada
  menampilkan “Bukti sedang diperiksa”; ini belum membuktikan upload putaran baru.
- Saat mode malam sistem diaktifkan, aplikasi tetap mengikuti tema terang yang
  sudah ada. Tidak ditambahkan tema gelap. Setelan HP dikembalikan ke font 1.0
  dan mode malam no; tidak dihapus data atau sesi aplikasi.
- Pada pemeriksaan pengingat sebelum P2, APK dipasang di Samsung SM A075F/Android 16, memakai sesi
  yang sudah ada. Katalog tanpa pesanan aktif, Riwayat, teks Android 200%, dan
  force-stop/buka kembali dengan sesi login tetap tersimpan diperiksa. Ukuran
  teks dikembalikan ke 100%. Tidak dibuat pesanan nyata baru.
- **Belum diuji di HP pada putaran P2:** 60 malam, perubahan harga nyata,
  satu/beberapa pembayaran aktif, transisi upload ke review, expiry tepat waktu,
  alur pembayaran/upload dan gesture Back pada alur itu, TalkBack, serta observasi
  kedipan berkelanjutan. Cakupan data tiruan tidak dianggap bukti
  keberhasilan seluruh alur Android nyata.
- Backend tidak berubah dan tesnya tidak dijalankan ulang. Hasil historis
  25 November: fondasi 10/10, harga 17/17 pada database sementara.
- Build masih memperingatkan kompatibilitas mendatang Gradle 8.12.0, AGP 8.9.1,
  Kotlin 2.1.0/KGP. Upgrade toolchain tidak termasuk pekerjaan ini.

## Memasang dan mencoba di HP

Pertahankan web development pada port 3000. Jika belum berjalan, terminal Git Bash:

```bash
cd /c/app_wisma_binangkit/admin_web
npm run dev
```

Sambungkan Samsung dengan USB debugging. Terminal Git Bash kedua:

```bash
cd /c/app_wisma_binangkit/tamu_mobile
adb devices -l
adb -s SERIAL_HP reverse tcp:3000 tcp:3000
adb -s SERIAL_HP install -r build/app/outputs/flutter-apk/app-debug.apk
```

Buka Wisma Binangkit di HP. Sesuaikan serial bila perangkat berbeda. Instalasi
`-r` mempertahankan data; jangan hapus data aplikasi saat menguji pemulihan sesi.
APK USB ini memerlukan reverse port setiap kali USB/ADB tersambung ulang.
Untuk menjalankan melalui Flutter, sesudah reverse:

```bash
flutter run --no-pub -d SERIAL_HP --dart-define=API_BASE_URL=http://127.0.0.1:3000/api
```

## Satu putaran uji HP gabungan P2 dan P1

Status putaran ini **belum dinyatakan lulus** hanya dari tes otomatis. Gunakan
akun/unit development dan tanggal kosong; jangan reset database. Siapkan satu
gambar bukti bertuliskan “BUKTI UJI” tanpa data rekening/identitas pribadi.
Catat ID dan tenggat dari backend, bukan 15 menit baru dari jam saat halaman dibuka.

### A. Tanggal dan rincian, sebelum membuat pesanan

1. Buka Pesan Unit. Checkout belum dapat dipilih sebelum check-in.
   Pilih check-in D; checkout paling awal D+1. Pada kalender maupun mode ketik,
   D dan tanggal sebelumnya harus tidak dapat dikonfirmasi sebagai checkout.
2. Pilih D+1, cek ketersediaan. Ringkasan menampilkan satu malam, subtotal/total;
   rincian awal tertutup. Buka/tutup “Lihat rincian tarif per malam”; tanggal dan
   tarif benar, tidak muncul nomor pesanan, dan total tidak berubah.
3. Ganti checkout menjadi D+60. Harga/konfirmasi lama harus hilang sampai cek
   ketersediaan baru berhasil. Buka rincian dan gulir hingga D+59; D+60 tidak
   boleh menjadi malam yang ditagih. Tutup untuk kembali ke ringkasan.
4. Ubah check-in menjadi sama dengan atau melewati checkout lama. Checkout
   dikosongkan dan petunjuk memilih ulang terlihat. Konfirmasi belum tersedia.
   Pilih checkout baru: total masih menunggu Cek Ketersediaan.
5. Sebagai pembanding, ubah check-in tanpa melewati checkout lama. Checkout tetap,
   tetapi penawaran lama tetap dibersihkan. Bila jaringan gagal ketika mengecek
   harga baru, nominal/konfirmasi lama tidak boleh kembali.
6. Kembali ke masa inap pendek dua malam dengan tanggal kosong untuk langkah B.
   Langkah A hanya mencari penawaran; belum membuat pesanan atau hold.

### B. Perubahan harga dan satu pembayaran aktif A

Gunakan resep tarif pada bagian “Regresi P1” di bawah. Uji total berubah serta
total tetap pada penawaran yang belum dibuat menjadi reservasi. Periksa:

- Pemberitahuan muncul sebelum ringkasan/rincian dan persetujuan.
- Tanggal, tarif sebelumnya, dan terbaru langsung terlihat saat rincian tertutup.
  Buka lalu tutup rincian: perbandingan tetap terlihat.
- Tidak ada pesanan baru sampai persetujuan eksplisit ditekan.

Setujui penawaran terakhir satu kali untuk membuat **pesanan A**. Catat ID dan
tenggat WIB. Tahap pembayaran memuat satu ringkasan, instruksi transfer, dan unggah.
Kembali ke katalog: pengingat ringkas serta badge pembayaran 1. Tekan Lanjutkan
dan gunakan Back Android beberapa kali; ID/tenggat tetap. Tutup paksa aplikasi,
buka kembali, lalu lanjutkan ID yang sama. Lakukan langkah berikut sebelum tenggat A.

### C. Beberapa pesanan, bukti, dan hold B yang dibiarkan berakhir

1. Saat A masih menunggu pembayaran, gunakan Cari tanggal lain. Pesanan A tetap
   dapat dibuka dan petunjuk pencarian tidak mengubahnya terlihat.
2. Untuk pesanan B, coba check-in tepat pada tanggal checkout A, checkout sehari
   kemudian, pada unit yang sama. Jika tanggal itu kosong menurut backend,
   penawaran harus tersedia: checkout A tidak dianggap malam yang ditempati.
   Pilih tanggal kosong lain bila sudah ada pesanan lain yang sah.
3. Konfirmasi B sekali dan catat ID/tenggat. Katalog menampilkan satu pengingat
   jumlah, bukan tumpukan kartu. Buka Riwayat terkait; badge menghitung A dan B
   yang masih sah. **Jangan unggah bukti untuk B**; gunakan B untuk uji expiry.
4. Buka A melalui Riwayat. Jika ingin menguji pemulihan upload, putuskan jaringan
   sebentar ketika mengirim gambar uji, lalu sambungkan kembali dan ulangi pada
   ID A selama tenggat sah. Tidak boleh tercipta reservasi tambahan.
5. Setelah upload A berhasil dan status backend Menunggu Konfirmasi, periksa
   “Bukti sedang diperiksa” dan “Lihat detail”; tidak ada tenggat, rekening,
   atau ajakan membayar lagi. Badge pembayaran berkurang (hanya B yang sah).
6. Setelah tenggat B lewat, badge/pengingat pembayaran B dan unggah berhenti.
   Riwayat/detail B tetap dapat dibuka dengan ID lama; tenggat tidak dimulai ulang.
   A tetap mengikuti status pemeriksaan backend. Jangan membuat ulang B untuk
   menganggap uji pemulihan berhasil.

Jika persiapan memakan waktu hingga A kedaluwarsa sebelum upload, catat sebagai
expiry nyata; ulangi skenario pembayaran pada satu pesanan uji baru yang jelas,
bukan dengan menganggap ID A memiliki tenggat baru.

### D. Teks besar, TalkBack, jaringan, dan catatan hasil

Sambil menunggu expiry B, perbesar teks Android 200% dan aktifkan TalkBack.
Periksa ringkasan, rincian panjang, tanggal, ID, status, tenggat serta tindakan
tetap terbaca/dapat ditekan. Pembuka rincian harus mengumumkan label dan keadaan
terbuka/tertutup. Perubahan harga serta petunjuk checkout harus dapat diketahui
melalui pembaca layar. Periksa urutan baca, badge jumlah, Back Android, dan
kembali ke posisi/halaman yang masuk akal. Kembalikan pengaturan setelah selesai.

Biarkan katalog 30–40 detik tanpa disentuh: refresh tidak mengganti konten dengan
loading besar atau menggesernya. Putus/sambungkan jaringan: konten sebelumnya
tetap; Riwayat tetap dapat dipakai saat unit gagal dimuat. Logout/login akun lain
untuk memastikan ID/pengingat/badge akun sebelumnya tidak terbawa.

Catat setiap bagian A–D sebagai lulus/gagal/belum dicoba, beserta ID A/B dan
tenggat aktual. Satu screenshot atau sukses build tidak membuktikan keseluruhan
putaran pembayaran, expiry, TalkBack, maupun performa.

### Regresi P1: tarif berubah tetapi total sama

Gunakan unit uji dan tanggal kosong yang berbeda dari pesanan sebelumnya.
Contoh dua malam: tarif dasar Rp200.000; tarif khusus malam 11 Desember 2026
Rp350.000, prioritas 100, aktif. Di HP pilih check-in 10 Desember dan checkout
12 Desember: total Rp550.000. Sesuaikan tanggal bila sudah lewat.

Biarkan penawaran terlihat. Di web ubah dasar menjadi Rp250.000 dan tarif khusus
menjadi Rp300.000. Di HP tekan Konfirmasi reservasi. Pesanan belum boleh dibuat:
pemberitahuan harus mendahului rincian, menyatakan total tetap sama, dan menandai
malam 10 Rp200.000 menjadi Rp250.000 serta malam 11 Rp350.000 menjadi Rp300.000.
Pesanan baru dibuat setelah **Setujui harga terbaru dan konfirmasi** ditekan.
Untuk total berubah, ulangi pada tanggal kosong lain dan ubah satu tarif.

Catat nomor pesanan, hasil aktual, dan pesan gagal. Jangan menyertakan password,
token, kode reset, atau bukti pembayaran pribadi dalam laporan.

## Tahap berikutnya

- Kedua P2 selesai pada kode/tes otomatis; hasil satu putaran HP masih perlu dicatat.
- Midtrans, refund, perubahan jadwal, kupon/promo, dan RabbitMQ.
