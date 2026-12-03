# Tahap 2A — Harga periode dan rincian tagihan

Label dan penyajian Android terbaru mengikuti [panduan P1/P2](UX_RESERVASI_P1.md).
Pembayaran otomatis sandbox dilanjutkan pada [Tahap 2B](TAHAP_2B_PEMBAYARAN.md),
tanpa menghitung ulang snapshot/tagihan yang sudah tersimpan.

## Kebijakan tarif

- Tarif dasar berasal dari `units.harga_per_malam`. Weekend biasa memakai tarif
  dasar jika tidak ada aturan khusus aktif yang meliput tanggal tersebut.
- Pemilik mengatur tarif per unit melalui Manajemen Unit → Tarif Periode.
  Setiap aturan memiliki nama, tanggal awal, tanggal akhir, nominal per malam,
  prioritas 1–1000 dan status aktif. Tanggal awal serta akhir **termasuk** malam
  yang dikenai tarif tersebut; periode satu tanggal diperbolehkan.
- Angka prioritas terbesar menang. Dua aturan **aktif** pada unit dan prioritas
  sama ditolak jika periodenya beririsan, termasuk pada tanggal batas bersama.
  Draft nonaktif boleh beririsan, tetapi mengaktifkannya harus lolos validasi lagi.
- Periode menginap tetap `[checkin, checkout)`. Checkout tidak ditagih. Tanggal
  kalender divalidasi secara ketat; perhitungan memakai tanggal UTC, dengan batas
  hari ini menurut Asia/Jakarta. Maksimal 366 malam per reservasi untuk membatasi
  ukuran perhitungan dan respons rincian.
- Semua aturan aktif yang beririsan diambil dengan satu query, lalu dihitung per
  malam di memori. Harga berupa Rupiah bulat positif; total dibatasi kapasitas
  INTEGER PostgreSQL. Subtotal sama dengan total pada tahap ini.

## Penawaran, persetujuan, dan pesanan tersimpan

1. `POST /api/mobile/reservations/check-availability` mengembalikan ketersediaan,
   `jumlah_malam`, `total_tagihan`, `rincian_harga` dan `quote_token`.
2. Tamu meninjau tanggal, tarif dan subtotal setiap malam, jumlah malam, subtotal
   serta total sebelum menekan **Setujui rincian dan lanjutkan**.
3. `POST /api/mobile/reservations` menerima tanggal, unit, `quote_token`, serta
   header `Idempotency-Key`. Nominal atau rincian yang dikirim klien diabaikan.
4. Di dalam transaksi, backend mengunci unit, memeriksa ulang slot dan menghitung
   ulang harga. Token penawaran diikat dengan HMAC pada unit, seluruh pasangan
   tanggal/tarif dan total. Token bukan sumber nominal; tarif tetap dibaca dari DB.
5. Jika harga berbeda, respons 409 berkode `PRICE_CHANGED` berisi penawaran baru.
   Token yang tidak disertakan menghasilkan `PRICE_CONFIRMATION_REQUIRED`.
   Kedua kondisi tidak membuat reservasi baru. Perubahan tarif antar-malam tetap
   terdeteksi meskipun jumlah total sama.
6. Flutter menampilkan rincian terbaru dan meminta tamu menekan **Setujui harga
   terbaru dan lanjutkan**. Tidak ada retry pembuatan pesanan secara otomatis.
7. Sesudah berhasil, total dan snapshot rincian disimpan dalam reservasi. Hold
   pembayaran 15 menit baru dimulai saat pembuatan pesanan ini. Perubahan tarif
   dasar/periode, penonaktifan atau penghapusan aturan tidak menghitung ulang
   tagihan pesanan yang sudah dibuat.
8. Retry dengan idempotency key yang sama mengembalikan pesanan tersimpan sebelum
   validasi penawaran baru, sesuai perilaku fondasi. Upload gagal dilanjutkan pada
   pesanan yang sama. Kunci dengan unit/tanggal berbeda tetap ditolak.

Snapshot JSON `rincian_harga` versi 1 berisi `jumlah_malam`, `rincian_malam`
(tanggal, tarif, subtotal, sumber, nama dan ID aturan), `subtotal` dan
`total_tagihan`. Nilai dan nama aturan di dalamnya merupakan salinan saat pesan.

Reservasi lama tetap mempunyai `total_tagihan` asli dan `rincian_harga = NULL`.
Web dan mobile menjelaskan bahwa rincian per malam tidak tersedia. Sistem tidak
membagi total lama menjadi tarif perkiraan atau memakai tarif unit saat ini
sebagai tarif historis.

## Hubungan implementasi

- `admin_web/lib/pricing.ts`: kalkulasi bersama untuk simulasi pemilik dan API,
  pembuatan/pemeriksaan token penawaran.
- `admin_web/lib/reservation-dates.ts`: aturan tanggal bersama.
- `admin_web/lib/rate-schema.ts` dan `rate-service.ts`: validasi dan penyimpanan
  tarif, termasuk penolakan benturan dalam transaksi dengan lock unit.
- `admin_web/lib/reservation-service.ts`: alokasi atomik, cek ulang harga dan
  penyimpanan snapshot; penguncian, idempotensi dan hold fondasi dipertahankan.
- `admin_web/src/app/(admin)/unit/[id_unit]/tarif/`: pengaturan tarif dan simulasi.
- `admin_web/components/bill-breakdown.tsx`: tampilan rincian pada simulasi,
  verifikasi pembayaran dan detail kalender pemesanan web.
- `tamu_mobile/lib/features/reservasi/`: model, pengiriman persetujuan penawaran,
  penanganan perubahan harga dan konfirmasi sebelum alokasi.
- `tamu_mobile/lib/shared/widgets/price_breakdown_card.dart`: rincian sebelum
  konfirmasi, pada Detail Pesanan dan panel rincian di Riwayat.

Semua perubahan tarif periode, perubahan tarif dasar melalui Edit Unit, serta
alokasi menggunakan lock baris unit yang sama. Validasi benturan prioritas
dilakukan layanan aplikasi; penulisan langsung ke database di luar layanan harus
mengikuti kebijakan ini juga.

## Migration dan rollout lokal

Migration additive: `20261103000000_period_pricing`.
Migration menambah tabel `unit_rates` dan kolom JSONB nullable
`reservations.rincian_harga`. Tidak ada penghapusan, reset atau backfill rincian
pesanan lama. Migration fondasi yang sudah diterapkan tidak perlu ditandai ulang.

Sebelum menguji pada database aplikasi, backup database dan hentikan akses tulis
web/mobile. Pastikan target `DATABASE_URL` adalah database yang dimaksud tanpa
menampilkan nilainya. Dari `admin_web`, jalankan satu per satu:

```bash
node node_modules/prisma/build/index.js migrate status
node node_modules/prisma/build/index.js migrate deploy
node node_modules/prisma/build/index.js generate
```

Restart web dan jalankan ulang Flutter versi Tahap 2A. APK lama yang belum
mengirim `quote_token` tidak dapat mengonfirmasi pesanan baru; backend akan meminta
peninjauan rincian. API dan mobile harus diperbarui bersama. Jangan memakai
`migrate reset` atau `db push`.

## Pemeriksaan otomatis

Dari `admin_web`:

```bash
npm run lint
node node_modules/typescript/bin/tsc --noEmit --incremental false
npm run test:dev
npm run test:pricing
npm run test:integration
npm run test:storage
npm run build:test
npm run test:production
```

Build dan server pengujian memakai `.next-pp-test`, terpisah dari `.next` milik
server development pengguna. Build aplikasi biasa tetap `npm run build`.
Tes HTTP membuat database sementara `wisma_pp_test_*`, memerlukan PostgreSQL lokal
dengan CREATEDB, lalu membersihkan database tersebut. Suite development memakai
port 3108 dan produksi 3107, sehingga kedua suite HTTP dijalankan berurutan.
`test:pricing` mencakup kalkulasi unit dan alur HTTP beserta Server Actions pemilik.
`test:dev` memeriksa startup dan restart halaman login serta API autentikasi
menggunakan argumen `npm run dev` yang sebenarnya.

Dari `tamu_mobile`:

```bash
flutter analyze --no-pub
flutter test --no-pub
export GRADLE_OPTS='-Dorg.gradle.jvmargs=-Xmx2g -Dorg.gradle.workers.max=2'
flutter build apk --debug --no-pub --dart-define=API_BASE_URL=http://127.0.0.1:3000/api
```

Perintah `export` di atas untuk Git Bash. Pada PowerShell, gunakan
`$env:GRADLE_OPTS='-Dorg.gradle.jvmargs=-Xmx2g -Dorg.gradle.workers.max=2'`.
APK debug yang dibangun memakai alamat API USB tersebut dan memerlukan
`adb reverse tcp:3000 tcp:3000` saat dijalankan pada HP.

## Panduan uji manual web dan HP Android

1. Setelah migration lokal selesai, jalankan `npm run dev` dari `admin_web`.
   Buka `http://localhost:3000` dan login admin.
   Script development menggunakan Webpack; jika proses lama masih memakai
   Turbopack, hentikan dengan Ctrl+C lalu jalankan ulang `npm run dev`.
2. Sambungkan HP dengan USB debugging. Dari terminal Git Bash di `tamu_mobile`:

   ```bash
   adb devices
   adb -s ID_HP reverse tcp:3000 tcp:3000
   export GRADLE_OPTS='-Dorg.gradle.jvmargs=-Xmx2g -Dorg.gradle.workers.max=2'
   flutter run --no-pub -d ID_HP --dart-define=API_BASE_URL=http://127.0.0.1:3000/api
   ```

3. Gunakan unit uji dengan tanggal mendatang yang kosong. Contoh: tarif dasar
   Rp200.000, tarif khusus Rp350.000 untuk malam 10–11 Desember 2026, prioritas 100.
   Sesuaikan contoh tanggal bila diperlukan agar tetap berada di masa mendatang.
4. Di Manajemen Unit → Tarif Periode, simpan aturan tersebut. Periksa simulasi:
   8–10 Desember = 2 malam normal/Rp400.000; 10–12 Desember = 2 malam khusus/
   Rp700.000; 9–13 Desember = 4 malam campuran/Rp1.100.000. Pastikan checkout tidak
   masuk daftar malam yang ditagih.
5. Di HP, pilih tanggal yang sama dan Cek Ketersediaan. Cocokkan setiap tanggal,
   tarif, subtotal dan total dengan simulasi web sebelum menyetujui pesanan.
6. Sebelum menekan persetujuan di HP, ubah tarif terkait dari web. Ketika tamu
   menyetujui penawaran lama, aplikasi harus menampilkan perubahan dan rincian
   baru. Pesanan belum dibuat sampai persetujuan kedua diberikan.
7. Setelah pesanan dibuat, ubah lagi tarif di web. Rincian di pembayaran, Riwayat,
   Detail Pesanan dan verifikasi admin harus tetap mengikuti snapshot saat pesan.
   Kirim gambar contoh bukti transfer lalu setujui dari web; tidak perlu transfer
   uang sungguhan. Periksa rincian juga pada event kalender setelah disetujui.
8. Coba aturan aktif lain berprioritas sama yang bertumpuk: harus ditolak. Prioritas
   lebih tinggi boleh bertumpuk dan menang hanya pada malam yang diliput. Aturan
   nonaktif tidak memengaruhi harga; aktivasi draft yang bentrok harus ditolak.
9. Buka pesanan lama dan cocokkan total aslinya. Rincian per malam harus dinyatakan
   tidak tersedia. Coba kembali pemulihan upload, masa hold, tanggal bentrok,
   pergantian tamu pada checkout, serta akses bukti tanpa login sesuai FONDASI_PP.md.

Hasil manual Tahap 2A harus dicatat terpisah dari konfirmasi uji manual fondasi
tanggal 3 November 2026. Build APK dan tes widget tidak membuktikan interaksi UI
Tahap 2A pada HP fisik. Integrasi Midtrans, refund, perubahan jadwal, kupon dan
RabbitMQ berada di tahap berikutnya.
