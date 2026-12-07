# Penyelesaian Tahap 2 Wisma Binangkit

Fitur di bawah sudah disambungkan ke kode admin dan Android. Pemeriksaan manual, suite integrasi, migrasi database aplikasi, dan transaksi Sandbox untuk putaran ini menunggu instruksi pengujian.

| Modul | Kondisi awal | Hasil implementasi |
| --- | --- | --- |
| Pembatalan dan refund | Pengajuan, keputusan, refund manual, dan aturan development sudah ada | Pengaturan produksi tersimpan sebagai revisi kebijakan. Dasar refund memeriksa dana terverifikasi setelah diskon, top-up, dan pengembalian selisih yang tercatat. Menolak pengajuan setelah check-in aktual. Refund nol tetap dapat membatalkan reservasi sesuai kebijakan. |
| Perubahan jadwal | Penawaran, persetujuan, dan selisih Midtrans Sandbox sudah ada | Batas jumlah dan waktu dapat diatur. Riwayat menyimpan setiap status serta harga. Opsi harga turun dapat membuat kewajiban pengembalian selisih manual terpisah. Selisih yang terlambat tetap masuk pemeriksaan. |
| Menginap dan kalender | Status lama `Selesai` dipakai untuk konfirmasi, tanpa catatan kedatangan | Admin mencatat check-in/check-out aktual, blok pemeliharaan, dan pesanan luar aplikasi. Semua jalur alokasi memeriksa rentang checkout eksklusif di bawah lock unit. Kalender menampilkan sumber dan alasan. |
| Loyalitas dan kupon | Belum tersedia | Satu check-out aktual menambah satu masa inap. Kupon personal terbit dari ambang aktif, memiliki masa berlaku, dan direkam pada snapshot harga. Lock kupon mencegah pemakaian ganda lintas unit. |
| Aduan dan notifikasi | Belum tersedia | Percakapan per pesanan, status, penyelesaian, dan lampiran privat. Pusat notifikasi untuk akun tamu dan admin dibuat dari outbox transaksi. Worker mendukung PostgreSQL lokal dan RabbitMQ. Push eksternal opsional membutuhkan adapter. |
| Analitik dan ekspor | Dasbor pemasukan dan refund dasar | Dasbor, laporan, API, PDF, dan XLSX memakai definisi okupansi, tren, dan ledger yang sama. Ekspor dibuat oleh worker dan dapat diunduh oleh admin yang mengajukannya. |

## Aturan dan kompatibilitas

- Status historis `Selesai` tetap bermakna terkonfirmasi untuk kompatibilitas. Check-in dan check-out aktual disimpan terpisah bersama admin pencatat. Baris historis tanpa timestamp tidak dihitung sebagai masa inap selesai. Check-in aktual menyelesaikan pengajuan yang masih menunggu dengan alasan kedatangan tamu. Pencatatan check-out lebih awal tidak mengubah alokasi tanggal yang sudah disepakati.
- Pesanan luar aplikasi memerlukan akun tamu terdaftar, tanggal, unit, dan catatan sumber. Sistem menahan tanggal dan menampilkan pembayaran belum tercatat. Hanya check-out aktual yang masuk progres loyalitas, termasuk jika masa inap dicatat dari luar aplikasi. Lokasi operasi ada di **Pemesanan → Operasional menginap**.
- Menu **Kebijakan** mencatat parameter dan alasan tiap revisi. Tanpa revisi aktif, pengajuan baru dan penerbitan kupon tidak memiliki aturan produksi. Flag development lama masih tersedia untuk data uji. Batas refund mendadak memakai kurang dari jumlah jam yang ditentukan. Tepat pada batas menggunakan aturan pembatalan lebih awal jika tersedia. Check-in terjadwal dan aktual diperiksa sebelum persetujuan.
- Contoh development refund mendadak memakai 50% dari dana sah. Aturan harga turun untuk jadwal memakai selisih tarif bersih. Jika konfigurasi memilih pengembalian, admin mencatat kewajiban lalu menandai penyelesaian setelah mengembalikan dana di luar aplikasi. Pembatalan atau perubahan berikutnya menunggu jika pengembalian selisih sebelumnya masih belum selesai. Jalur pengembalian manual tidak mengirim permintaan refund ke Midtrans.
- Kupon berlaku untuk akun penerima. Check-out berulang pada pesanan yang sama memakai catatan aktual yang sama. Jumlah penerbitan dijaga oleh indeks hadiah per akun. Konfigurasi boleh memilih 5%, 10%, 15%, atau 20%. Ubah ambang secara terencana karena kebijakan baru dipakai pada check-out berikutnya. Kupon terbit mempertahankan persentase dan tanggal kedaluwarsa asal. Kupon pada hold gagal dapat tersedia kembali selama belum kedaluwarsa. Pembayaran berhasil mengonsumsi kupon, termasuk jika pesanan kemudian dibatalkan. Perubahan jadwal memakai persentase pada snapshot tagihan dan tidak menerbitkan kupon baru.
- Aduan menampilkan 100 pesan terakhir pada setiap tiket. Lampiran gambar dibatasi 2 MB, divalidasi, dikonversi ke WebP, dan disajikan dari endpoint privat dengan otorisasi setiap permintaan.

## Worker, RabbitMQ, dan penyimpanan ekspor

`npm run jobs:work` menjalankan worker terpisah dari web. Dengan RabbitMQ, publisher mengirim ID outbox ke antrean durable dan menunggu publisher confirm. Consumer mengirim ack setelah pekerjaan ditangani. PostgreSQL menyimpan pekerjaan, retry, lease, dan hasil. Jika `RABBITMQ_URL` kosong atau broker terputus, worker mengambil pekerjaan langsung dari PostgreSQL. Sambungan broker dicoba ulang sambil worker tetap memproses outbox dan melepas hold yang kedaluwarsa. Retry pekerjaan memakai jeda yang bertambah hingga delapan percobaan. Tetapkan antrean berbeda untuk setiap database. [RabbitMQ tentang confirm dan acknowledgement](https://www.rabbitmq.com/docs/confirms)

### Jalankan broker lokal

1. Isi `WISMA_RABBITMQ_PASSWORD` pada berkas privat `.env.rabbitmq.local` di root proyek. Isi `WISMA_RABBITMQ_USER` jika ingin nama selain `wisma_dev`. Gunakan nilai yang sama selama volume Compose ini dipakai.
2. Dari root proyek, jalankan `docker compose --env-file .env.rabbitmq.local -f infra/rabbitmq/compose.yaml up -d --wait`. AMQP tersedia di `127.0.0.1:5672` dan panel broker di `http://127.0.0.1:15672`. Kedua port hanya mendengarkan di komputer lokal.
3. Di `admin_web/.env`, isi `RABBITMQ_URL` dengan akun broker lokal. Pilih `RABBITMQ_STAGE2_QUEUE` yang khusus untuk database tersebut. URL lokal mengikuti format `amqp://USER:PASSWORD@127.0.0.1:5672?heartbeat=15`. URL-encode karakter khusus pada nama dan kata sandi.
4. Dari `admin_web`, jalankan `npm run jobs:work` untuk database aplikasi yang sudah dimigrasikan. Untuk Sandbox baru, jalankan `npm run sandbox:local -- --rabbitmq`. Opsi `--rabbitmq` menjalankan worker dengan antrean khusus sesi. Jika broker belum dipasang, `npm run sandbox:local -- --worker` menjalankan alur yang sama melalui PostgreSQL.

Tes broker terisolasi tersedia melalui `npm run test:rabbitmq`. Atur `RABBITMQ_TEST_URL` di terminal ke broker AMQP lokal. Tes memakai antrean dan database sementara, mengirim ulang satu event, memutus koneksi worker, lalu memeriksa pemulihan. Tanpa variabel tersebut tes broker dilewati.

```dotenv
RABBITMQ_URL=
RABBITMQ_STAGE2_QUEUE=wisma.stage2.jobs
NOTIFICATION_PUSH_WEBHOOK_URL=
NOTIFICATION_PUSH_WEBHOOK_TOKEN=
```

Isi `RABBITMQ_URL` menggunakan koneksi broker khusus lingkungan tersebut, misalnya format `amqps://USER:PASSWORD@HOST:5671/VHOST`. Gunakan kredensial dan izin antrean yang disediakan pengelola. Sambungkan adapter push HTTPS jika tersedia. Adapter menerima ID akun dan sinyal pembaruan inbox, memvalidasi bearer token, memetakan akun ke kanal push, dan menduplikasi berdasarkan header `Idempotency-Key`. Push perangkat Android bergantung pada adapter dan registrasi perangkat miliknya. Pusat notifikasi dalam aplikasi dapat dipakai tanpa push.

PDFKit membangun dokumen PDF. `fflate` membungkus berkas XLSX dari sel bertipe teks dan angka. File hasil dibuat dalam proses worker dan disimpan sebagai data privat PostgreSQL. Ekspor memuat agregat dan tren harian, tanpa informasi pribadi tamu. Menu **Laporan** memperlihatkan status antrean dan hasil. [Dokumentasi PDFKit](https://pdfkit.org/docs/getting_started.html)

## Definisi laporan

- Filter kalender memakai awal dan akhir periode inklusif dalam WIB, maksimum 366 hari. Satu malam adalah satu tanggal sebelum checkout. **Kapasitas malam** adalah malam unit pada filter dikurangi blok pemeliharaan bertanggal yang efektif. Status pemeliharaan global tanpa riwayat tanggal tidak dipakai untuk menghitung kapasitas historis.
- **Okupansi terjadwal** adalah malam unit terkonfirmasi dibagi kapasitas malam. Pesanan luar aplikasi ikut mengisi okupansi. Hold awal dan hold jadwal baru belum masuk okupansi. **Reservasi mulai** menghitung reservasi terkonfirmasi per tanggal check-in pada jadwal yang berlaku.
- **Pemasukan** dikelompokkan berdasarkan checkout terjadwal. Catatan pembayaran awal PAID, saldo historis yang sesuai kontrak lama, dan top-up yang benar-benar diterima dijumlah terpisah. Nominal revisi reservasi tidak dijumlahkan sebagai pendapatan baru. Dana terlambat tercatat sekali dan tetap diberi tanda pemeriksaan pada daftar transaksi terkait.
- **Pengembalian dana** dihitung pada tanggal pencatatan selesai dalam WIB. Refund pembatalan dan pengembalian selisih adalah dua catatan terpisah. Kewajiban, penolakan, dan pengembalian gagal belum mengurangi pemasukan. Biaya operasional berlaku tingkat properti. Filter satu unit menampilkan pemasukan setelah pengembalian tanpa mengalokasikan biaya properti.
- Dasbor, API `GET /api/admin/reports?dari=...&sampai=...&unit=...`, dan file memakai definisi serta filter identik. Ekspor mengambil angka saat worker menjalankan job. Bandingkan dengan tampilan yang dimuat ulang pada data uji yang sama.
- Rincian per unit menghitung satu reservasi terkonfirmasi sekali jika rentangnya beririsan dengan periode. Tren harian menghitung reservasi pada tanggal check-in. Kapasitas nol ditampilkan sebagai **Tidak ada kapasitas**, sementara unit kosong dengan kapasitas tersedia memiliki okupansi **0%**.
- Pengembalian yang masih diproses ditampilkan terpisah berdasarkan tanggal kewajiban dibuat dalam WIB. Excel memiliki sheet **Ringkasan**, **Per Unit**, **Tren Harian**, dan **Keuangan**. PDF menyertakan waktu pembuatan dan definisi setiap metrik. Ekspor menampilkan **Dalam antrean**, **Sedang diproses**, **Gagal dibuat**, atau tindakan **Unduh**.

Jika kedua pengajuan tertutup padahal pembayaran telah diverifikasi, lihat alasan
di Detail Pesanan. Buka **Kebijakan** pada web yang memakai database sesi yang
sama untuk memeriksa aktivasi. Sesi Sandbox baru memerlukan penyimpanan kebijakan
uji kembali. Klik **Buat PDF** atau **Buat Excel** untuk melihat format terbaru
setelah worker memakai kode baru. Hasil ekspor lama mempertahankan berkas yang
dibuat pada saat job dijalankan.

## Migration

Siapkan cadangan dan gunakan urutan migration yang sudah ada. Basis pembatalan dan jadwal memakai `20261203000000_manual_refunds` dan `20261203010000_schedule_changes`. Tahap ini menambah `20261203020000_stage2_operations` untuk penginapan, kebijakan, blok, kupon, aduan, antrian, ekspor, dan audit jadwal. `20261203030000_stage2_outbox_events` menambahkan trigger peristiwa. Kedua file baru belum diterapkan pada database aplikasi di sesi implementasi.

Terapkan terlebih dahulu pada database terisolasi. Setelah pengujian dan persetujuan rollout, periksa target `DATABASE_URL`, terapkan `npx prisma migrate deploy`, jalankan `npx prisma generate`, dan restart web serta worker. Hindari downgrade skema yang sudah menampung catatan audit atau hasil refund. Putuskan retensi aduan, lampiran, dan ekspor sesuai kebutuhan operasional.

## Checklist gabungan yang dijalankan setelah diminta

### Persiapan

1. Jalankan perintah berikut **hanya saat tahap pengujian disetujui**. Suite backend membuat database PostgreSQL sementara dan memakai provider tiruan. Pastikan port uji tersedia dan gunakan direktori build terpisah dari server development.

   ```powershell
   cd C:\app_wisma_binangkit\admin_web
   $env:WISMA_TEST_DIST_DIR = '.tmp/next-stage-operations'
   npm run test:stage2
   $env:MIDTRANS_FINISH_URL = 'http://127.0.0.1:3113/api/payments/midtrans/return'
   npm run test:cancellations
   $env:MIDTRANS_FINISH_URL = 'http://127.0.0.1:3114/api/payments/midtrans/return'
   npm run test:schedules
   $env:MIDTRANS_FINISH_URL = 'http://127.0.0.1:3108/api/payments/midtrans/return'
   npm run test:payments
   npm run test:pricing
   npm run test:integration
   npx prisma validate
   npm run lint
   npx tsc --noEmit --incremental false
   cd ..\tamu_mobile
   flutter analyze --no-pub
   flutter test --no-pub
   ```

2. Buka terminal baru dari `admin_web`. Mulai sesi dengan `npm run sandbox:local -- --worker` untuk provider tiruan atau `npm run sandbox:midtrans -- --worker` untuk Simulator Midtrans. Gunakan flag `--rabbitmq` bersama `--worker` setelah menyediakan broker uji. Sesi mengisolasi worker ke database sementara, memakai antrean yang berbeda, dan menonaktifkan push eksternal.
3. Pakai akun yang dicatat pada berkas privat sesi. Buka admin melalui `http://127.0.0.1:3109/login`. Di HP USB gunakan `adb reverse tcp:3000 tcp:3109`, lalu jalankan Flutter dari `tamu_mobile` dengan `flutter run --no-pub -d R9RYB01GAKT --dart-define=API_BASE_URL=http://127.0.0.1:3000/api`. Ikuti [panduan Finish URL dan webhook Sandbox](TAHAP_2B_PEMBAYARAN.md).
4. Isi **Kebijakan** di database uji. Gunakan contoh refund 50% untuk batas 24 jam, jam check-in yang masih memungkinkan uji, batas perpindahan sesuai skenario, serta ambang kupon lima dengan persentase contoh. Ulangi pengujian harga turun dalam mode tinjau dan pengembalian.

### Skenario yang harus dicatat

| Area | Perjalanan dan hasil yang perlu diperiksa |
| --- | --- |
| Pembatalan/refund | Bukti yang belum disetujui gagal mengajukan. Uji akun lain, dua ketukan, dua tab admin, ketepatan estimasi, penolakan, tanggal terlepas setelah persetujuan, proses/gagal/selesai, serta ulangi pencatatan referensi yang sama. |
| Perubahan jadwal | Uji harga sama, lebih mahal, lebih murah, perubahan tarif setelah penawaran, irisan malam sendiri, slot penuh, checkout eksklusif, dan perubahan bersamaan dengan pembatalan. Periksa ID dan waktu hold tetap ketika aplikasi di-resume. |
| Midtrans Sandbox | Bayar hanya selisih. Cocokkan original dan order selisih. Uji gagal, expiry, pembayaran terlambat setelah slot dialokasikan ulang, verifikasi webhook HTTP 200, serta notifikasi duplikat. Pada kasus terlambat, admin melihat dana masuk tanpa perpindahan. |
| Check-in/check-out | Buat blok pemeliharaan dan pesanan luar aplikasi. Pastikan alasan serta sumber terlihat dan tidak ada pemasukan otomatis. Uji konflik antara blok, hold, dan reservasi. Tolak check-out sebelum check-in, ulangi check-out, lalu periksa status menginap terpisah dari pembayaran. |
| Loyalitas | Selesaikan lima masa inap aktual. Periksa progres, hadiah dan tenggat di HP. Uji satu kupon dari dua pemesanan bersamaan, kupon akun lain/kedaluwarsa, harga setelah diskon, pemulihan hold gagal, dan perubahan jadwal tanpa tambahan hitungan. |
| Aduan dan notifikasi | Kirim tiket bergambar, coba unggah file rusak atau terlalu besar, uji akses akun lain dan tanpa sesi. Balas, ubah status, catat penyelesaian. Hentikan worker sementara dan cek transaksi tetap tersimpan. Jalankan kembali dan cek inbox sesuai penerima. Untuk RabbitMQ, putuskan koneksi sementara lalu cek retry dan bahwa pesan duplikat tidak menambah notifikasi. |
| Laporan dan ekspor | Gunakan beberapa unit dan rentang checkout, masukkan satu pengembalian pada tanggal WIB lain, bandingkan Dasbor/API/PDF/Excel. Pastikan pembayaran awal, top-up, refund, dan pengembalian selisih hanya tercatat sekali. Buka PDF/Excel, uji unduhan oleh akun lain, dan pastikan kegagalan worker meninggalkan status antrean atau gagal yang dapat ditinjau. |

Simpan nomor reservasi, referensi Sandbox, waktu WIB, perubahan okupansi/pemasukan, serta hasil masing-masing kasus. Keputusan yang masih dibutuhkan dari pemilik mencakup jam operasional dan minimum pemberitahuan, batas jumlah perubahan, persentase pembatalan dan penanganan harga turun, ambang/persen/masa berlaku kupon, serta proses rekonsiliasi dan retensi data. Kredensial broker, Midtrans Sandbox, dan adapter push diisi sesuai lingkungan masing-masing.
