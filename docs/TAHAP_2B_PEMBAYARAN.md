# Tahap 2B — Midtrans Snap sandbox

Implementasi 26 November 2026. Fitur secara default **tidak aktif**, hanya menerima
environment `sandbox`, dan tidak membuka endpoint produksi. Pembayaran manual
tetap tersedia. Refund, perubahan jadwal, promo, RabbitMQ, push notification, dan
operasional check-in/check-out belum termasuk tahap ini.

Alur kembali diperbaiki 27 November: backend mengirim callbacks.finish menuju
halaman return netral, dengan konfigurasi MIDTRANS_FINISH_URL. Untuk sandbox USB,
Finish URL dashboard adalah `http://127.0.0.1:3109/api/payments/midtrans/return`;
HP membutuhkan adb reverse port 3109 selain port API 3000. Sejak 2 Desember,
halaman tersebut menyediakan tombol **Buka aplikasi Wisma Binangkit** untuk
APK yang mendukung tautan kembali. Lihat
[ALUR_KEMBALI_MIDTRANS.md](ALUR_KEMBALI_MIDTRANS.md) untuk bukti sandbox nyata,
pemisahan Finish URL dan webhook serta hasil uji HP.

Perbaikan 27 November: [diagnosis pembukaan Snap](DIAGNOSIS_CHECKOUT_MIDTRANS.md)
membedakan penolakan provider, hasil create ambigu, dan kegagalan launcher.
Credential awal ditolak HTTP 401. Setelah diganti pengguna, probe dan pembuatan/
pembukaan checkout sandbox nyata di Edge berhasil; pengujian HP dan settlement/
webhook nyata masih terpisah. Probe Core menerima HTTP 200 dengan JSON status_code
404 maupun HTTP 404 sebagai hasil order diagnostik belum ada.

## Keputusan integrasi dan sumber resmi

Dokumentasi resmi diperiksa pada 26 November 2026:

| Sumber | Keputusan |
|---|---|
| [Snap Integration Guide](https://docs.midtrans.com/docs/snap-snap-integration-guide) | Snap redirect checkout; pembuatan token hanya di backend dengan Basic Auth Server Key. Ini berbeda dari produk API BI SNAP. |
| [Access Keys](https://docs.midtrans.com/docs/access-keys) | Sejak 28 Oktober 2026, verifikasi memakai Signature Secret Key terpisah. Tidak ada fallback ke Server Key. |
| [HTTP Notification](https://docs.midtrans.com/docs/https-notification-webhooks) | Webhook adalah POST publik dengan signature; status tetap diperiksa melalui GET Status terautentikasi. Contoh lama yang memakai Server Key tidak dipilih. |
| [Expire a Snap Session](https://docs.midtrans.com/reference/expire-a-snap-session) | Expiry halaman berbeda dari expiry metode; minimum durasi yang didokumentasikan 5 menit. Gunakan blanket expiry dengan waktu awal tetap. |
| [Snap Advanced Feature](https://docs.midtrans.com/docs/snap-advanced-feature) | Token tersimpan digunakan kembali. Sebelum metode dipilih, regenerasi pada order ID yang sama menggantikan token lama. Jangan membuat order ID baru untuk respons ambigu. |
| [GET Status](https://docs.midtrans.com/reference/get-transaction-status) | Status berasal dari backend provider; tidak ditemukan sebelum pemilihan metode bukan bukti pembayaran gagal. |
| [url_launcher](https://pub.dev/packages/url_launcher) | Plugin Flutter resmi untuk membuka URL HTTPS melalui browser eksternal. Tidak ada credential di APK. |

Backend memakai `fetch` Node; tidak menambah SDK Midtrans yang berpotensi masih
mengikuti contoh signature lama. Flutter menambah satu dependency langsung,
`url_launcher ^6.3.3`, beserta plugin platform transitifnya. Browser dipilih agar
tidak memelihara WebView, JavaScript bridge, atau tokenisasi kartu sendiri.

Tahap awal mengaktifkan VA BCA, BNI, dan Permata melalui `enabled_payments`.
Kartu, wallet/app deeplink, QRIS, dan metode lain belum diklaim tersedia.
Client Key tidak dibutuhkan untuk redirect ini. Merchant ID opsional untuk
pengecekan tambahan bila diisi. Produksi memerlukan rollout terpisah.

## Arsitektur

```mermaid
sequenceDiagram
    participant A as Android
    participant B as Backend
    participant D as PostgreSQL
    participant M as Midtrans sandbox
    A->>B: Bayar reservasi yang sudah ada
    B->>D: Lock unit, pilih jalur, simpan intent + lease
    D-->>B: Commit sebelum jaringan
    B->>M: Create Snap dengan order_id stabil dan total tersimpan
    M-->>B: Token dan checkout URL privat
    B->>D: Simpan hasil bila lease masih dimiliki
    B-->>A: Detail ID sama dan checkout URL
    A->>M: Browser checkout
    M->>B: Webhook signature
    B->>M: GET Status kanonik
    B->>D: Lock unit, catat dana dan periksa alokasi
    A->>B: Resume / polling detail / Periksa status
    B-->>A: Status dari backend
```

- `lib/midtrans.ts`: konfigurasi sandbox, timeout, signature, validasi payload/URL,
  pembuatan Snap dan GET Status.
- `lib/payment-service.ts`: persiapan intent, lease, rekonsiliasi dan settlement.
- `lib/payment-ledger.ts`: jalur manual dan pemasukan tepat sekali.
- `lib/payment-view.ts`: DTO privat serta pemetaan status kompatibel.
- `lib/payment-monitor.ts`: query admin terukur, tanpa token/checkout URL.
- `tamu_mobile/.../payment_actions.dart`: pemilihan jalur, browser, kegagalan dan
  pemeriksaan status. Memakai polling/lifecycle bersama yang sudah tersedia.

Panggilan jaringan tidak menahan transaksi atau row lock. Tahap persiapan memakai
lock unit yang sama dengan alokasi/upload/verifikasi. Lease 30 detik disimpan di
DB, timeout provider 8 detik, pemeriksaan status dibatasi minimal 15 detik per
intent. Kegagalan sementara mempertahankan data dan identitas transaksi.

## Data dan status

Migration `20261126000000_midtrans_sandbox` menambah tabel `payment_attempts`.
Satu `id_reservasi` unik mempunyai satu intent/jalur tetap pada tahap ini:

- UUID internal, `channel` MANUAL/MIDTRANS, status, nominal yang diharapkan, IDR.
- `provider_order_id` unik dan stabil (`WB-` + UUID tanpa dash), identitas transaksi
  provider unik jika sudah tersedia, metode dan status provider.
- Token/checkout URL privat, expiry, waktu bayar/diterima/konfirmasi jika diketahui.
- Flag/alasan pemeriksaan, data lama, lease, waktu pemeriksaan dan kode gangguan.
- Index untuk antrean pemeriksaan serta pencarian berdasarkan jalur/status.

| Status pembayaran | Makna |
|---|---|
| PREPARING | Intent sudah tersimpan; hasil pembuatan belum tersedia |
| READY | Checkout tersimpan; belum ada status pembayaran kanonik |
| PENDING | Provider menunggu pembayaran |
| UNKNOWN | Hasil provider belum pasti; bukan bukti gagal |
| MANUAL_REVIEW | Bukti manual sedang diperiksa |
| PAID | Dana/pembayaran tervalidasi tercatat; periksa `needs_review` untuk konfirmasi reservasi |
| FAILED / EXPIRED | Provider/manual menyatakan gagal atau kedaluwarsa; tidak membuat tagihan baru |

`PAID` tidak diturunkan oleh pending/expire lama. Settlement sah yang datang
setelah status terminal tetap dapat dicatat. Perubahan dana seperti refund atau
chargeback ditandai untuk pemeriksaan, tanpa menjalankan refund otomatis.

Kontrak `status_pesanan = Selesai` dipertahankan untuk kompatibilitas dan
berarti reservasi disetujui/pembayaran diterima, **bukan selesai menginap**.
UI memakai “Terkonfirmasi”. API menambahkan `status_reservasi`,
`status_pembayaran`, dan `status_menginap = null`.

Data lama Selesai diberi catatan manual PAID dengan total asli; Menunggu
Konfirmasi diberi MANUAL_REVIEW. Waktu bayar/konfirmasi historis tetap NULL.
Snapshot lama yang tidak tersedia tidak direka. Reservasi menunggu pembayaran
tanpa bukti belum dikunci ke jalur manual sehingga masih dapat memilih jalur.
Total lama nonpositif tidak diubah/backfill ke tabel berconstraint positif;
audit anomali tersebut sebelum rollout. Fallback laporan mempertahankan nilai
historis Selesai yang belum mempunyai catatan pembayaran.

## Pencegahan pembayaran ganda dan pemulihan

1. Backend mengabaikan nominal yang dikirim klien, memakai `total_tagihan`
   reservasi tersimpan, dan memeriksa pemilik serta kelayakan pembayaran.
2. Pilihan jalur disimpan atomik. Setelah intent Midtrans atau pilihan manual
   tersimpan, tidak ada perpindahan jalur pada tahap ini. Bukti manual yang
   diperiksa tidak bisa dilewati dengan membuat Snap; upload manual juga ditolak
   bila jalur Midtrans telah dimiliki. Transfer di luar aplikasi tetap merupakan
   tindakan pengguna; jangan memberi instruksi transfer ulang pada jalur otomatis.
3. Ketukan/retry bersamaan memperoleh intent yang sama. Unique constraint dan
   lock unit melindungi pilihan jalur; lease melindungi jaringan provider.
4. Bila provider berhasil tetapi respons/persistensi terputus, simpan UNKNOWN.
   Setelah lease/backoff, cek order yang sama. GET 404 tidak menggagalkan pesanan.
   Regenerasi hanya memakai order ID yang sama, dengan expiry awal yang sama;
   tidak memakai suffix waktu baru. Bila provider sudah mengenali transaksi,
   baca statusnya tanpa membuat tagihan lain.
   URL Snap yang sudah tersimpan dipertahankan meskipun GET Status 404 sebelum
   metode dipilih. Tidak diregenerasi hanya karena 404. Jika provider sudah pending tetapi URL
   hilang, tandai untuk admin; tidak membuat tagihan lain. Settlement kemudian
   tetap dapat diproses melalui catatan yang sama.
5. Kegagalan menyimpan hasil setelah provider sukses dapat dipulihkan karena
   intent telah di-commit lebih dahulu. Hasil lease lama tidak boleh menimpa
   pemrosesan baru atau PAID.
6. Intent terminal tidak diganti dengan tagihan baru. Pemeriksaan admin diperlukan
   untuk kondisi ambigu. Snapshot, ID reservasi, dan hold tidak diulang.

## Tenggat dan pembayaran terlambat

Hold tetap 15 menit sejak reservasi dibuat. Payload Snap mengirim `expiry`
dengan `start_time` WIB yang diturunkan dari tenggat awal, durasi 15 menit.
Presisi dibulatkan ke bawah satu detik agar tidak melewati deadline backend.
Tidak mengirim `page_expiry` relatif yang mengalahkan expiry tersebut.

Kebijakan aplikasi secara konservatif mensyaratkan sisa 5 menit 15 detik untuk
membuat/regenerasi checkout (minimum durasi dokumentasi ditambah buffer jaringan).
Ini bukan klaim bahwa dokumentasi menetapkan minimum sisa persis 5:15. URL yang
sudah tersimpan boleh dilanjutkan selama masih sah, tanpa mengulang expiry.
Sisa yang tidak cukup ditolak secara jelas; bila belum memilih jalur, manual
masih tersedia pada hold yang sama.

- Dana dibayar sebelum tenggat tetapi webhook terlambat: periksa waktu provider
  serta seluruh alokasi aktif dengan lock unit. Konfirmasi hanya jika slot bebas.
- Dana dibayar setelah hold, waktunya tidak konsisten/tidak dapat dibuktikan saat
  hold sudah habis, unit perawatan, atau slot sudah dialokasikan ulang: simpan
  PAID dan `needs_review`; jangan mengonfirmasi atau menggeser reservasi lain.
- Status belum pasti saat hold habis: slot tetap dilepas oleh mekanisme fondasi.
  Monitor admin menandai intent belum pasti untuk pemeriksaan walaupun tamu tidak
  kembali membuka aplikasi. Tidak menganggap uang masuk atau gagal tanpa bukti.
- Pemeriksaan admin tidak otomatis memesan ulang slot atau menjalankan refund.
  Dana review perlu ditelusuri di dashboard provider dan ditangani operator;
  workflow resolusi/refund otomatis masih backlog.

Checkout tetap eksklusif. Pembayaran tidak mengubah tanggal, harga, atau snapshot.

## Kontrak API

Semua API tamu memerlukan JWT dan pemilik reservasi. Respons privat memakai
`Cache-Control: private, no-store`. URL Snap hanya tersedia pada detail/pembuatan
pembayaran milik pemilik yang masih sah; daftar riwayat dan monitor admin tidak
mengirim URL atau token. Snap token tidak dikirim sebagai field API mobile.

| Endpoint | Perilaku |
|---|---|
| `POST /api/mobile/reservations/:id/payments` | Body `{ "channel": "MANUAL" }` atau `MIDTRANS`; memulihkan intent yang sama. 200 tersedia, 202 masih dipersiapkan/belum pasti. |
| `POST /api/mobile/reservations/:id/payments/status` | Pemeriksaan terbatasi, bukan konfirmasi dari klien. Mengembalikan reservasi yang sama. |
| `GET /api/mobile/reservations/:id` | Detail dan rekonsiliasi terbatasi untuk jalur Midtrans; gangguan provider tidak mengganti data dengan kegagalan besar. |
| `GET /api/mobile/reservations/me` | Ringkasan privat akun; tanpa checkout URL dan tanpa memanggil provider untuk setiap baris. |
| `POST /api/payments/midtrans/notification` | Tanpa sesi pengguna; signature dan GET Status memvalidasi provider. Payload maksimum 16 KiB. |
| `GET /api/payments/midtrans/return` | Petunjuk kembali ke aplikasi; query sukses tidak mengubah status. |
| `GET /api/admin/payments` | Sesi admin terverifikasi; maksimum 100 baris, filter review, dan pemasukan rentang `[from,to)`. |

Webhook memeriksa signature dengan SHA512 atas order/status_code/gross_amount
dan **Signature Secret Key**, melalui pembandingan konstan waktu. Kemudian
GET Status berotorisasi Server Key memastikan status kanonik; signature sendiri
tidak mengikat seluruh atribut transaksi. Nominal, IDR, order, transaction ID,
merchant bila diatur, fraud, dan hubungan reservasi diperiksa sebelum pencatatan.

Busy/gangguan provider menghasilkan 503 dan kegagalan internal 500 agar dapat
dipulihkan/retry. Signature salah 401, payload/identitas tidak sah 4xx; tidak
menulis pembayaran. Tidak mencatat payload mentah, kunci, signature, atau URL
checkout ke log. Notifikasi ulang tidak menggandakan pemasukan.

Tidak ada job server global baru. Webhook, detail yang dibuka, tombol pemeriksaan,
dan tindakan admin memicu rekonsiliasi. Android tetap memakai satu polling
foreground 10 detik; lease/backoff DB membatasi panggilan provider dan tidak
menumpuk permintaan. Polling katalog membaca DB, bukan satu provider call per kartu.

## Web admin dan pemasukan

Buka Pembayaran → Pantau transaksi pembayaran (`/pembayaran/transaksi`). Filter
Perlu pemeriksaan menampilkan kasus dana/keadaan ambigu. Admin melihat reservasi,
jalur/metode, nominal, identitas provider, status, waktu dan tindakan Periksa status.
Verifikasi bukti manual tetap melalui Dasbor dan tidak boleh memproses jalur otomatis.

Laporan memakai satu query snapshot untuk menjumlahkan PAID sekali per reservasi,
ditambah fallback Selesai tanpa ledger. Dana PAID yang perlu pemeriksaan termasuk
uang masuk; tidak otomatis berarti reservasi terkonfirmasi. Basis periode laporan
tetap tanggal checkout agar laporan lama tidak diam-diam berpindah basis. Waktu
pembayaran ditampilkan terpisah; tidak dipakai untuk mengarang riwayat menginap.
Nominal bruto tersimpan digunakan; biaya provider/potongan tamu tidak diasumsikan.

## Konfigurasi

Contoh tersedia di `admin_web/.env.example`; isi nilai hanya pada berkas lokal
yang diabaikan Git, bukan APK, source, terminal bersama, atau laporan:

```dotenv
MIDTRANS_ENABLED=false
MIDTRANS_ENVIRONMENT=sandbox
MIDTRANS_SERVER_KEY=
MIDTRANS_SIGNATURE_SECRET_KEY=
MIDTRANS_MERCHANT_ID=
MIDTRANS_FINISH_URL=http://127.0.0.1:3109/api/payments/midtrans/return
```

Untuk mengaktifkan sandbox secara sengaja, ubah flag lokal menjadi true dan isi
Server Key serta Signature Secret Key sandbox dari Access Keys. Server Key perlu
izin Snap Checkout Write dan pembacaan status Core API. Merchant ID opsional;
jika diisi harus cocok. Tidak ada Client Key atau credential pada Flutter.
Konfigurasi tidak lengkap menyembunyikan pilihan otomatis dan menolak create
dengan 503; alur manual tetap tersedia sebelum jalur dipilih.

Flag false menghentikan create/regenerasi baru. URL transaksi yang sudah ada dan
rekonsiliasinya masih dapat dilanjutkan selama sah; pertahankan kunci/webhook untuk
menuntaskan transaksi yang sudah berjalan. Jangan memutar kunci tanpa rencana drain.

## Sesi pengujian lokal terisolasi

`npm run sandbox:local` membuat DB sementara `wisma_pp_test_*`, akun sintetis,
provider tiruan dan server `127.0.0.1:3109`. Monitor berisi contoh lunas, bukti
manual diperiksa, dan dana review. Ini **bukan transaksi Midtrans nyata**; URL
checkout tiruan tidak membuktikan halaman pembayaran provider dapat digunakan.
Status provider diuji oleh `npm run test:payments`.

`npm run sandbox:check` memeriksa otorisasi sandbox tanpa order/nominal/data
pelanggan. Server sesi yang siap belum membuktikan key diterima atau checkout
dapat dibuka. Lihat panduan diagnosis untuk hasil HTTP yang diharapkan.

Credential akun sintetis hanya ditulis ke berkas privat di `.tmp/.../sandbox-session.json`;
terminal menampilkan lokasinya, bukan password. Baca lokal tanpa menyalinnya ke
log/chat. Ctrl+C menutup server, menghapus berkas credential dan database sesi.
PostgreSQL lokal perlu CREATEDB; helper tidak membaca data reservasi aplikasi.
`npm run sandbox:local -- --smoke` memeriksa persiapan lalu langsung membersihkan sesi.

Sesi dan suite/build menggunakan `.next-pp-test`; jalankan bergantian. Server
pengguna `.next`/port 3000 tidak dihentikan. Setelah memutus proses paksa, periksa
DB/proses sesi yang tertinggal dan jangan menghapus database lain.

## Sandbox nyata, webhook publik, dan HP

1. Buat `admin_web/.env.sandbox.local` berisi konfigurasi Midtrans sandbox yang
   lengkap dan `MIDTRANS_ENABLED=true`. File ini diabaikan Git. Koneksi PostgreSQL
   lokal untuk membuat DB sementara dapat tetap berasal dari `.env`; jangan
   menyalin data pelanggan nyata ke sesi sandbox.
2. Jalankan `npm run sandbox:midtrans`. Sesi ini memakai provider sandbox nyata,
   data sintetis, port 3109, dan credential akun uji pada file privat lokal. Tidak
   ada reservasi otomatis yang membuat tenggat habis selama menyiapkan webhook.
3. Webhook membutuhkan URL HTTPS yang dapat dijangkau internet, menuju
   `/api/payments/midtrans/notification`. **adb reverse hanya menghubungkan HP ke
   PC; tidak membuat webhook dapat dijangkau Midtrans.**
4. Untuk membatasi paparan, tinjau contoh
   [ingress Nginx sandbox](../infra/nginx/midtrans-sandbox-webhook.conf).
   Ia mendengarkan loopback 3110 dan hanya meneruskan notification/return ke 3109;
   path lain 404. Uji `nginx -t` pada instalasi Anda. Contoh belum membuktikan
   Nginx/tunnel nyata sudah dikonfigurasi.
5. Bila memilih ngrok, tunnel-kan ingress terbatas tersebut, bukan seluruh port
   aplikasi: `ngrok http http://127.0.0.1:3110`. Periksa konfigurasi logging/inspeksi
   tunnel karena body webhook berisi data transaksi. Gunakan data sintetis dan
   tutup tunnel setelah selesai. [Dokumentasi CLI ngrok](https://ngrok.com/docs/gateway/agent/cli).
6. Atur Payment Notification URL di dashboard Midtrans sandbox ke URL HTTPS
   publik + path notification. Finish Redirect URL dapat diarahkan ke path return
   pada ingress yang sama. Tidak perlu login/cookie untuk kedua endpoint ini;
   endpoint lain tetap terlindungi. Pastikan `/login`, API akun, uploads dan
   private tidak bisa dibuka melalui URL tunnel.
7. Sambungkan HP, lihat `adb devices`, lalu untuk APK development API port 3000:

   ```bash
   adb -s SERIAL_HP reverse tcp:3000 tcp:3109
   adb -s SERIAL_HP install -r build/app/outputs/flutter-apk/app-debug.apk
   ```

   Perintah instalasi dijalankan dari `tamu_mobile`. Gunakan serial yang benar.
   Login menggunakan akun sintetis sesi. Mengganti backend membuat sesi login
   backend sebelumnya tidak berlaku; sebaiknya gunakan profil/perangkat uji.
   Jangan hapus data atau membuat pembayaran pada akun pribadi hanya untuk uji.
8. Pilih unit/tanggal kosong, tinjau harga dan konfirmasi sekali. Catat ID/tenggat.
   Buka Kelola pembayaran/detail ID sama dan pilih Midtrans. Browser harus
   membuka halaman Snap sandbox. Pilih salah satu VA yang didukung, lalu gunakan
   simulator bank yang ditautkan pada [panduan sandbox resmi](https://docs.midtrans.com/docs/testing-payment-on-sandbox).
   Gunakan nomor VA sandbox pada simulator; tidak perlu transfer uang nyata.
9. Kembali/Back ke aplikasi, gunakan Periksa status dan beri waktu backoff 15 detik.
   Cek Pembayaran berhasil/Terkonfirmasi, badge berkurang, tidak ada bayar/upload
   ulang, dan admin/keuangan mencatat nominal sekali. Cocokkan order/transaksi
   provider, ID reservasi, snapshot dan tenggat awal.
10. Ulangi pada pesanan uji berbeda: tutup browser sebelum memilih metode (404
    status belum gagal), tutup/buka aplikasi, putuskan koneksi, retry/ketukan
    berulang, biarkan hold lewat, dan periksa status yang membutuhkan admin.
    Untuk jalur manual pilih manual sejak awal; upload bukti dan verifikasi
    seperti fondasi. Jangan mencoba membayar pesanan otomatis lewat transfer manual.
11. Uji Back/resume, teks 200%, TalkBack (label, urutan baca dan keadaan tombol),
    pengingat ringkas, rincian panjang, serta perubahan harga P1/P2. Pembayaran
    dan approval tidak boleh terjadi hanya karena redirect atau membuka rincian.
12. Setelah selesai, tutup sesi/tunnel dan pulihkan reverse bila kembali memakai
    backend biasa: `adb -s SERIAL_HP reverse tcp:3000 tcp:3000`.

## Migration aplikasi, backup, rollout, rollback

Database aplikasi **tidak otomatis dimigrasikan pada pekerjaan ini**. Pengujian
migration dilakukan pada database sementara. Backend baru memerlukan tabel baru;
terapkan migration sebelum memakai versi ini pada database aplikasi.

1. Backup database PostgreSQL dalam format custom dan volume bukti privat ke
   lokasi aman di luar repo; uji pemulihan pada database terpisah. Jangan memasukkan
   dump, URL database, password, atau upload ke Git. Backup nyata belum dikerjakan.
2. Tinjau target DATABASE_URL serta riwayat migration tanpa mencetak nilainya;
   hentikan akses tulis selama penerapan. Pertahankan feature flag false.
3. Dari `admin_web`, jalankan satu per satu:

   ```bash
   node node_modules/prisma/build/index.js migrate status
   node node_modules/prisma/build/index.js migrate deploy
   node node_modules/prisma/build/index.js generate
   ```

   Jangan `migrate reset`, `db push`, menandai ulang baseline yang sudah applied,
   atau mengubah migration lama. Untuk database lama tanpa riwayat, ikuti prosedur
   baseline pada [FONDASI_PP.md](FONDASI_PP.md) terlebih dahulu.
4. Restart backend agar Prisma Client baru dimuat. Periksa total/snapshot lama,
   catatan legacy tanpa waktu bayar rekaan, approval manual, dan laporan. Deploy
   Flutter kompatibel sebelum mengaktifkan pilihan sandbox.
5. Uji sandbox terpisah dan webhook publik. Tidak ada pengaktifan produksi pada
   tahap ini; environment produksi ditolak oleh adapter.
6. Rollback operasional awal adalah mematikan flag, mempertahankan backend,
   webhook, kunci, serta ledger untuk drain/reconciliation. Jangan kembali ke
   kode sebelum 2B atau menghapus tabel saat transaksi otomatis masih mungkin
   dibayar. PAID yang perlu pemeriksaan harus tetap tercatat. Rollback kode penuh
   perlu review/backup tersendiri sesudah seluruh intent dituntaskan; tidak ada
   down-migration destruktif yang disediakan.

## Pemeriksaan dan keterbatasan

Hasil aktual 26 November 2026, seluruhnya dijalankan pada pekerjaan ini:

| Pemeriksaan | Hasil |
|---|---|
| Pembayaran (`test:payments`) | 27/27 lulus, provider HTTP tiruan dan DB sementara |
| Fondasi / tarif / storage | 10/10, 17/17, 1/1 lulus |
| Routing dev / login / Edge | 2/2, 8/8, 3/3 lulus |
| Build web terisolasi / tes build produksi | Berhasil / 13/13 lulus |
| ESLint / TypeScript / Prisma validate | 0 error (3 warning foto `<img>` lama) / lulus / valid; generate berhasil |
| Flutter analyze / seluruh tes Flutter | Bersih / 54/54 lulus, termasuk regresi P1/P2 |
| APK debug final | Berhasil, API `http://127.0.0.1:3000/api` |
| Sesi sintetis `sandbox:local -- --smoke` | Siap dan cleanup berhasil |
| Visual monitor web di Edge, 1440×1000 | Semua transaksi/filter pemeriksaan diperiksa; tanpa overflow horizontal halaman |

APK: `tamu_mobile/build/app/outputs/flutter-apk/app-debug.apk`. Tidak ada instalasi
atau pengujian pembayaran APK ini pada perangkat di putaran ini; ADB tidak
mendeteksi perangkat. Build masih memberi peringatan kompatibilitas mendatang
Gradle/AGP/Kotlin/KGP yang sudah ada. Tidak ada upgrade toolchain dalam tahap ini.

Rincian regresi dan kondisi penerapan dicatat pada [PROGRES_PP.md](PROGRES_PP.md).
`test:payments` memakai database sementara dan provider HTTP tiruan, bukan kunci
sandbox sungguhan. Ia menguji signature, nominal/kepemilikan, konkurensi, lock
tanpa jaringan, respons hilang/persist gagal, transisi status, dana terlambat,
keuangan tepat sekali, preservasi data lama dan kesesuaian skema Prisma.

Pada 3 Desember 2026, pengguna mengonfirmasi uji manual di HP Android dan web admin
melalui Midtrans Sandbox dengan BCA Virtual Account. Endpoint publik melalui
ngrok dan Nginx menerima notifikasi `settlement` dengan HTTP 200. Web admin
menampilkan reservasi terkonfirmasi sebelum pemeriksaan status manual, dan
tombol kembali membuka pesanan yang sama di HP. Pengguna juga mengonfirmasi
transfer manual dan pencatatan pemasukan sekali untuk masing-masing jalur.
Rincian hasil ada di [PROGRES_PP.md](PROGRES_PP.md).

Rollout dan transaksi produksi masih perlu diverifikasi. Pembatalan/perpindahan
jalur, refund, reschedule, promo, RabbitMQ, push, serta check-in/check-out tetap
tahap berikutnya.
