# Wisma Binangkit — Android tamu

<!-- impeccable:product-schema 1 -->

## Platform

android

Aplikasi Flutter di folder ini merupakan pendamping Android untuk layanan yang
sama dengan web admin. Sumber kebenaran produk bersama adalah
[PRODUCT.md di root](../PRODUCT.md), dikonfirmasi pemilik proyek 25 November 2026.
Dokumen ini menambahkan konteks Android; aturan bisnis bersama tetap mengikuti
dokumen root dan dokumentasi fondasi/Tahap 2A.

## Users

Tamu yang memilih unit homestay, menentukan tanggal, memahami harga, mengonfirmasi
reservasi, dan mengikuti pembayaran manual melalui HP Android. Tidak ada data
yang menetapkan usia atau tingkat kemampuan digital tertentu. Karakter homestay
keluarga dikonfirmasi sebagai arah produk.

## Product Purpose

Membantu tamu menyelesaikan pemesanan dengan langkah sederhana, informasi yang
jelas, serta cara melanjutkan proses ketika loading, jaringan, atau upload gagal.
Prioritas tamu seimbang dengan kebutuhan operasional pemilik/admin.

## Operating Context

- Flutter, Material, Riverpod, Dio, dan GoRouter; API bersama pada `admin_web/`.
- Alur utama: katalog → detail unit/foto/fasilitas → pilih tanggal → cek
  ketersediaan → baca harga setiap malam dan total → persetujuan → pembayaran
  manual atau Midtrans sandbox jika aktif → riwayat/detail pesanan.
- Antarmuka Indonesia, Rupiah, dan aturan kalender Asia/Jakarta.
- Evaluasi Android menggunakan perangkat/emulator Android. Tampilan Flutter web
  tidak menggantikan bukti perilaku Android, gesture Back, atau aksesibilitas HP.

## Capabilities and Constraints

- Katalog, detail unit, akun, penawaran dan rincian harga, konfirmasi reservasi,
  pembayaran manual, unggah bukti, serta riwayat/detail sudah diimplementasikan.
- Tiga P1 UX menambahkan penjelasan konfirmasi/hold, pemulihan referensi pesanan
  dari API akun dengan ID/tenggat yang sama, dan penanda tarif berubah per tanggal
  sebelum persetujuan ulang. Penawaran tanggal baru tidak mengubah pesanan aktif.
- Katalog menampilkan satu pengingat ringkas setelah sapaan; beberapa pesanan
  membuka daftar aktif di Riwayat. Badge Riwayat hanya menghitung pembayaran yang
  masih berlaku. Tahap pembayaran memakai satu ringkasan, instruksi transfer, dan
  unggah bukti. Status pemeriksaan bukti tidak menawarkan pembayaran ulang.
- P2 memusatkan tanggal, jumlah malam, subtotal, dan total pada ringkasan.
  Rincian tarif per malam dapat dibuka/tutup; perbandingan tarif berubah tetap
  terlihat sebelum persetujuan. Checkout dimulai sehari setelah check-in;
  checkout lama yang tidak sah dikosongkan. Tanggal baru memerlukan penawaran baru.
- Tahap 2B menyediakan pilihan jalur pada detail ID yang sama. Midtrans Snap
  sandbox dibuka melalui browser eksternal; kembali/resume membaca status backend.
  Jalur tersimpan tidak diganti dengan pembayaran lain saat respons belum pasti.
  Pilihan otomatis default belum aktif. Manual dan pemulihan upload tetap tersedia
  pada jalur manual; pembayaran lunas/review tidak menawarkan pembayaran ulang.
- Patuhi aturan harga backend, checkout eksklusif, persetujuan ulang perubahan
  harga, snapshot tagihan, hold 15 menit, idempotensi, penguncian unit, pemulihan
  upload, dan otorisasi bukti privat sebagaimana [konteks bersama](../PRODUCT.md).
- Reset password memakai kode sekali pakai; pengiriman saat development melalui
  berkas privat. Pengiriman produksi belum diimplementasikan.
- Midtrans produksi/metode selain VA sandbox, refund, perubahan jadwal, kupon/promo, dan RabbitMQ adalah tahap
  berikutnya; jangan menampilkan kemampuan tersebut seolah sudah tersedia.
- Dukungan iOS/tablet, target aksesibilitas formal, dan metrik penyelesaian tugas
  belum dikonfirmasi. Scaffold lintas platform bukan bukti dukungan yang sudah diuji.
- Hasil manual harga Tahap 2A dan keberhasilan ulang reset pada HP masih perlu
  konfirmasi terpisah. P1 dan pengingat ringkas telah diuji otomatis. Katalog tanpa
  pesanan aktif, Riwayat, teks 200%, dan pemulihan sesi diperiksa terbatas pada HP;
  putaran pembayaran aktif, expiry, upload, serta TalkBack masih memerlukan
  pemeriksaan perangkat. Kedua P2 selesai pada implementasi dan tes otomatis;
  hasil pemeriksaan fisik terperinci mengikuti panduan UX dan catatan progres.

## Brand Commitments

Wisma Binangkit berkarakter homestay keluarga. Android tamu harus ramah, nyaman,
bersih, ringan, mudah dibaca, dan mudah dioperasikan. Pertahankan identitas yang
konsisten dengan web admin melalui keputusan yang sesuai platform. Gunakan
animasi/dekorasi bila membantu interaksi dan gunakan kembali komponen/dependency
yang sesuai. Palet atau jenis huruf baru belum ditetapkan dalam init.

## Evidence on Hand

- `lib/features/katalog/`, `lib/features/reservasi/`, `lib/features/riwayat/`,
  `lib/shared/widgets/price_breakdown_card.dart`, dan `lib/config/router.dart`.
- `test/foundation_test.dart`, `test/pricing_test.dart`, dan `test/widget_test.dart`.
- `test/reservation_flow_test.dart`: konfirmasi, pemulihan ID/tenggat, lifecycle,
  harga berubah dengan total tetap, dan tata letak pada skala teks 200%.
- [Dokumentasi fondasi](../docs/FONDASI_PP.md),
  [harga Tahap 2A](../docs/TAHAP_2A_HARGA.md), dan
  [catatan progres](../docs/PROGRES_PP.md).
- [Pembayaran Tahap 2B](../docs/TAHAP_2B_PEMBAYARAN.md): sesi sintetis, sandbox
  nyata, webhook publik, label dan panduan uji Android.
- Logo/penamaan yang ada pada `lib/shared/widgets/wisma_brand_mark.dart`.

## Product Principles

1. Bantu tamu memahami unit, tanggal, harga, dan langkah berikutnya sebelum bertindak.
2. Pertahankan keamanan dan keandalan alur reservasi yang telah diuji.
3. Jelaskan perubahan/kegagalan dan bantu melanjutkan pesanan yang sama.
4. Hormati perilaku Android serta konsistensi identitas bersama; hindari
   kompleksitas antarmuka yang tidak membantu tugas tamu.
