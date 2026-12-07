# Progres Proyek Profesional Wisma Binangkit

## RabbitMQ lokal dan pengujian ulang Tahap 2

Konfigurasi Compose RabbitMQ tersedia di `infra/rabbitmq/compose.yaml`.
Worker memproses outbox langsung dari PostgreSQL saat koneksi broker putus,
kemudian kembali memakai RabbitMQ setelah tersambung. Pengujian RabbitMQ 4.4.1
di Windows membuktikan pengiriman ulang tetap menghasilkan satu notifikasi.
Web dan Android membaca status dari backend yang sama.
[Panduan menyalakan RabbitMQ](TAHAP_2_PENYELESAIAN.md#jalankan-broker-lokal)

Enam migrasi Tahap 2 diterapkan pada PostgreSQL lokal setelah backup dipulihkan
dan migrasi diuji di database terpisah. Pemeriksaan sebelum dan sesudahnya
mencocokkan data historis, termasuk 38 reservasi, 33 catatan pembayaran, lima
unit, dan 10 foto. Port 3000 kembali menampilkan katalog dan Riwayat asli.
Login admin lokal dan login tamu di Samsung SM A075F berhasil diperiksa.

Di Sandbox dengan login kedua akun, alur QA memverifikasi reservasi, bukti
transfer privat, persetujuan, pencatatan refund simulasi, pindah jadwal dengan
ID yang sama, aduan dengan lampiran privat dan balasan pemilik, notifikasi
RabbitMQ, serta ekspor PDF/XLSX. Checkout dari Midtrans
Sandbox merespons HTTP 200. Settlement dan webhook publik aktual masih perlu
pengujian terpisah. Pembayaran dan refund pada QA Sandbox tidak memindahkan uang.

Putaran ini meluluskan 112 tes backend/web dan 90 tes Flutter. Lint, TypeScript,
validasi Prisma, Flutter analyze, build produksi web, dan build APK debug
berhasil. Foto unit yang sudah tersimpan memakai image optimizer. Pratinjau
berkas baru memakai URL lokal browser yang dilepas saat tidak diperlukan.

## Formulir pembatalan dan rekening tujuan refund

Formulir Android menampilkan ringkasan pesanan dan estimasi refund, lalu
meminta alasan pembatalan. Untuk estimasi positif, tamu mengisi bank, nomor
rekening, dan nama pemilik rekening. Pengajuan Rp0 memakai alasan saja.
Estimasi yang berubah ditunjukkan sebelum tamu mengirim ulang.

Migration `20261204010000_refund_destinations` menyimpan rekening terenkripsi
di tabel terpisah. Detail tamu dan daftar admin menampilkan empat angka
terakhir. Admin dapat membuka rekening lengkap sesudah menyetujui pengajuan
dengan refund yang masih diproses atau gagal.
[Panduan pembatalan dan refund](PEMBATALAN_REFUND_V1.md)

Pada database sementara, 16 tes pembatalan, jadwal, dan Tahap 2 terfokus lulus.
Flutter analyze bersih, 89 tes Flutter lulus, dan APK debug berhasil dibuat.
Formulir diperiksa pada Samsung SM A075F dengan reservasi sintetis. Browser
Edge 390 px juga memverifikasi tampilan rekening admin dan tindakan
menyembunyikannya setelah diperiksa.

## Penyajian operasional admin dan aktivitas tamu

Ringkasan Dasbor menampilkan empat kartu keuangan dan grafik check-in harian
bersama rasio malam terisi. Rincian unit serta angka harian tersedia di
Dasbor dan Laporan. Ekspor PDF dan Excel tetap menggunakan filter WIB dan
unit yang sama. Dasbor menampilkan antrean lewat pintasan **Menunggu verifikasi**.

Pemesanan memberi jalur terpisah ke kalender, pencatatan menginap, dan
pengajuan pindah jadwal. Pembayaran memperjelas alur transaksi, pencatatan
refund, dan rekening transfer. Kebijakan menampilkan status aktivasi, akibat
masukan di dekat kolom, dan ringkasan keputusan sebelumnya.

Aduan tersedia sebagai percakapan per reservasi di web dan Android. Lampiran
tetap melalui endpoint privat. Lonceng di dekat profil membuka daftar kegiatan
dan menampilkan jumlah belum dibaca. Profil pengirim mengikuti pelaku yang
tercatat. Pemberitahuan otomatis dan pemberitahuan lama tanpa data pengirim
menampilkan Sistem Wisma Binangkit. Aplikasi Android memperbarui notifikasi
dan percakapan melalui polling foreground yang sama dengan reservasi.

Migration `20261204000000_notice_sender_activity` menambahkan atribusi pada
payload outbox dan event pembuatan reservasi aplikasi. Worker yang sama
memproses event tersebut. Untuk uji lokal, gunakan sesi Sandbox baru dengan
worker, misalnya `npm run sandbox:local -- --worker` dari `admin_web`.
Sesi yang sudah berjalan menyimpan data uji tersendiri. Pertahankan sesi itu
jika reservasinya masih dibutuhkan. Konfirmasi prosedur backup sebelum
menerapkan migration pada database operasional.

Pemeriksaan lokal mencakup build web, TypeScript, lint pada modul terkait,
empat tes Tahap 2 dan dua tes terfokus, serta build APK debug. Flutter analyze
bersih dan 88 tes lulus. Dua tes antarmuka baru memeriksa lonceng, nomor
reservasi, tampilan percakapan 320 dp dengan teks 200%, serta percobaan ulang
setelah gagal mengirim pesan. Pada Edge dengan data sintetis, balasan dari
web muncul satu kali pada API tamu. APK dipasang pada Samsung SM A075F dan
lonceng terlihat di Katalog.

## Perbaikan P1 UI/UX web admin dan Riwayat Android

Dasbor menempatkan antrean verifikasi sebelum analitik. Angka antrean membuka
bagian verifikasi. Daftar memperlihatkan nomor, unit, tanggal, total, bukti, dan
keputusan tanpa mengharuskan gulir horizontal di HP. Hasil verifikasi muncul di
antrean agar menu tetap dapat disentuh setelah keputusan. Ringkasan keuangan
menampilkan nominal dan tanda minus utuh, dengan kontras keterangan yang lebih
kuat. Navigasi sempit memakai menu yang dapat dibuka dengan sentuhan atau
keyboard.

Persetujuan pembatalan menampilkan nomor pesanan, unit, jadwal yang dilepas, dan
estimasi pengembalian sebelum admin menyimpan keputusan. Pencatatan refund
memakai alur admin yang sama.

Riwayat Android membagi pesanan menjadi **Perlu tindakan Anda**, **Menunggu
admin**, dan **Pesanan lainnya**. Pembayaran selisih dan konfirmasi harga baru
memakai status dari API. Tenggat WIB berasal dari backend. Tindakan jadwal
membuka bagian perubahan jadwal pada ID yang sama, lalu tamu memilih tindakan
di detail. Rincian tarif lengkap dapat dibuka dari Detail Pesanan.

Pada HP yang tersambung USB, akses web admin Sandbox melalui
`http://127.0.0.1:3109/dasbor` dengan pemetaan
`adb -s R9RYB01GAKT reverse tcp:3109 tcp:3109`. APK tamu menggunakan port
3000 pada HP, dengan pemetaan `adb -s R9RYB01GAKT reverse tcp:3000 tcp:3109`.
Gunakan akun fixture hanya pada sesi Sandbox.

Pada PostgreSQL terisolasi, browser Edge berlebar 390 px berhasil membuka bukti
privat, menyetujui dan menolak pembayaran, meninjau dan memutuskan pembatalan,
serta mencatat refund uji. Nominal dan tanda minus diperiksa pada 320, 390,
1280, dan 1440 px. Suite perubahan jadwal lulus 6/6, TypeScript dan lint terfokus
bersih. Flutter analyze bersih dan 72 tes terfokus lulus, termasuk Riwayat
320 dp dengan teks 200%, tenggat selisih, dan pemulihan ID. APK debug berhasil
dibuat. Uji APK terbaru dan web admin pada HP fisik masih menunggu.

## Verifikasi pengajuan pembatalan RES-000003

Pada Sandbox port 3109, pembayaran Midtrans Rp200.000 untuk RES-000003
terverifikasi, check-in terjadwal 13 Desember 2026, dan check-in aktual belum
dicatat. Web admin dan Detail Pesanan sama-sama membaca revisi pembatalan
terbaru dengan aktivasi nonaktif. Tarif pembatalan sudah tersimpan. Revisi di
sesi pengguna dipertahankan untuk keputusan admin.

Formulir admin kini memperjelas aktivasi dan arti persentase lebih awal yang
kosong atau nol. Detail Pesanan membedakan kebijakan nonaktif, pengaturan
bermasalah, aturan lebih awal kosong, tenggat lewat, dan informasi yang gagal
dimuat. Pengajuan yang diterima berlabel **Menunggu persetujuan admin** di
detail, Riwayat, dan daftar admin.

Suite pembatalan pada PostgreSQL terisolasi dengan Midtrans tiruan lulus 8/8.
Uji ini menyimpan kebijakan dari formulir admin, memeriksa respons API, lalu
mengirim pengajuan pada pesanan yang sama. Pengajuan Rp0 tampil di web admin.
Slot tetap terisi sampai persetujuan, lalu tersedia kembali. TypeScript dan lint
backend terfokus lulus. `flutter analyze --no-pub` bersih, delapan widget test
lulus, dan APK debug untuk API port 3000 berhasil dibuat. Uji pengajuan di HP
fisik dan pengujian gabungan Tahap 2 masih menunggu. Tidak ada migrasi baru.
[Panduan pembatalan dan refund](PEMBATALAN_REFUND_V1.md).

## Perbaikan pengajuan tamu dan laporan Tahap 2

Pemeriksaan read-only menemukan Sandbox aktif di port 3109 dengan keempat
migration terkait terpasang melalui skema fixture. Dua pesanan aplikasi sudah
terbayar dan belum check-in, sementara database sesi belum memiliki revisi
kebijakan pembatalan atau perubahan jadwal. Database aplikasi dari `.env`
masih belum memiliki keempat migration itu. APK debug lokal berisi URL loopback
port 3000, dan HP yang terpasang belum dapat diperiksa karena ADB tidak melihat
perangkat. Launcher web dan worker sesi menggunakan database uji yang sama.

Detail Pesanan kini menampilkan alasan dari backend ketika pengajuan ditutup
dan memberi tombol jika memenuhi syarat, termasuk pembatalan dengan refund nol.
Transfer manual historis tetap memerlukan bukti verifikasi di catatan pembayaran.
Untuk baris lama yang sudah terverifikasi dan belum memiliki snapshot tarif,
dasar refund memakai total tagihan tersimpan. Baris hasil backfill dengan
status PAID saja tetap memerlukan verifikasi.

Dasbor, API, PDF dan XLSX memakai satu dataset laporan. Rincian per unit dan
status antrean ekspor ditambahkan. Keuangan memisahkan pembayaran awal, tambahan
jadwal, pengembalian selesai, dan pengembalian dalam proses. PDF menampilkan
periode WIB dan definisi, sementara XLSX memakai empat sheet dengan sel angka.

Pada PostgreSQL sementara, tes fokus lulus 2/2, regresi pembatalan 7/7, dan regresi
jadwal 6/6 dengan provider tiruan. Flutter analyze bersih dan 54 tes terfokus
lulus. PDF diperiksa dengan render halaman dan XLSX dibuka untuk memverifikasi
tipe sel. Uji gabungan, HP fisik, dan transaksi nyata belum dijalankan.
Panduan [Tahap 2](TAHAP_2_PENYELESAIAN.md) menjelaskan aktivasi dan basis laporan.

## Pemulihan startup Sandbox Tahap 2

Startup Sandbox berhenti sebelum web dan worker berjalan karena migration
`20261203020000_stage2_operations` memakai nama constraint yang berbeda dari
nama yang dibuat PostgreSQL pada tabel pembatalan. Nama constraint diperiksa
pada database sementara dan migration diperbaiki. Pembersihan sesi sekarang
menangani koneksi idle yang ditutup PostgreSQL dan mencatat nama migration
serta SQLSTATE ketika startup gagal.

Pemeriksaan startup `sandbox:midtrans -- --worker --smoke` mencapai port 3109
dan membuat berkas akun uji, lalu menutup sesi sementara. Suite integrasi
`test:stage2` lulus 4/4 pada PostgreSQL sementara, termasuk notifikasi outbox
dan ekspor PDF/XLSX. Pembayaran Midtrans dan pengujian HP tidak dijalankan
pada pemeriksaan startup ini.

## Implementasi sisa Tahap 2

Pembatalan dan perubahan jadwal memakai kebijakan dengan riwayat keputusan.
Operasional menginap mencatat waktu aktual, blok pemeliharaan, dan reservasi
luar aplikasi. Android menyediakan progres loyalitas, pemakaian kupon, tiket
aduan, dan notifikasi. Admin memiliki kalender operasional, balasan aduan,
notifikasi, serta laporan dan antrean ekspor PDF/XLSX.

Pekerjaan latar belakang memakai outbox PostgreSQL dengan opsi RabbitMQ dan
adapter push. Migration baru mencakup data operasional dan trigger outbox.
Putaran pengujian gabungan, penerapan migration pada database aplikasi, uji HP,
dan Midtrans Sandbox ditunda sesuai instruksi. Kode telah diperiksa secara
statis dengan TypeScript, Dart, serta pemeriksaan sintaks skrip worker.
Pengaturan pemilik, konfigurasi eksternal, dan langkah pengujian tersedia di
[panduan penyelesaian Tahap 2](TAHAP_2_PENYELESAIAN.md).

## Perubahan jadwal reservasi v1

Android menampilkan pengajuan dan status perubahan pada Detail Pesanan serta
Riwayat. Web admin menyediakan **Pemesanan → Perubahan jadwal** dan menampilkan
penahanan tanggal baru di kalender. Jadwal lama dipertahankan sampai perpindahan
berhasil, termasuk saat pembayaran selisih gagal atau diterima terlambat.

Harga sama dapat dipindahkan setelah persetujuan. Harga lebih tinggi membuat
satu tagihan selisih Midtrans Sandbox dengan tenggat backend 15 menit. Perubahan
tarif membutuhkan persetujuan ulang. Harga lebih rendah masuk peninjauan admin
sampai kebijakan pengembalian selisih disepakati. Pengajuan pembatalan dan
perubahan jadwal berbagi penguncian unit. Satu perubahan yang berhasil per
reservasi menjadi batas sementara versi pertama.

Migration `20261203010000_schedule_changes` menambah riwayat tanggal, harga,
keputusan, dan pembayaran selisih. Pengaktifan membutuhkan flag dan jam check-in
WIB. Pada PostgreSQL sementara, 6 tes perubahan jadwal, 7 tes pembatalan/refund,
dan 33 regresi pembayaran lulus. Provider pembayaran menggunakan fixture tiruan.
TypeScript, validasi Prisma, dan build web terisolasi lulus. ESLint mencatat
3 peringatan foto unit yang sudah ada. Flutter analyze bersih dan 77 tes lulus.
APK debug dengan API `http://127.0.0.1:3000/api` berhasil dibangun.

Putaran uji gabungan berikutnya mencakup pembatalan/refund, perubahan jadwal,
pembayaran selisih Sandbox, kalender, dan Riwayat. Uji HP dan Sandbox nyata
untuk fitur ini belum dilaksanakan. Lihat [panduan perubahan jadwal](PERUBAHAN_JADWAL_V1.md).

## Pembatalan reservasi dan refund manual v1

Tamu dapat mengajukan pembatalan dari Detail Pesanan setelah pembayaran
terverifikasi. Admin memutuskan melalui **Pembayaran → Pembatalan dan refund**.
Persetujuan melepas tanggal dan membuat catatan refund yang diproses. Penolakan
mempertahankan reservasi dan menampilkan alasan kepada tamu. Admin mengembalikan
dana di luar aplikasi dan mencatat hasilnya, termasuk kegagalan. Dasbor mencatat
refund selesai terpisah dari pembayaran awal.

Contoh uji memberi estimasi 50% dari biaya menginap tersimpan jika pengajuan dan
persetujuan dilakukan kurang dari 24 jam sebelum jam check-in WIB yang ditetapkan
melalui environment. Aturan uji mati secara default dan belum tersedia di
produksi. Pemilik perlu menetapkan aturan resmi dan sumber data check-in aktual.

Migration `20261203000000_manual_refunds` menambahkan dua tabel. Pada PostgreSQL
sementara, 7 tes pembatalan dan refund serta 33 regresi pembayaran lulus dengan
provider Midtrans tiruan. TypeScript, validasi Prisma, build web terisolasi, dan
smoke test sandbox lokal lulus. ESLint memberi tiga peringatan `<img>` dari
komponen foto unit yang sudah ada. Flutter analyze bersih dan 74 tes Flutter
lulus, termasuk retry pada pesanan yang sama serta formulir 320 dp dengan teks
200%. Build APK debug dengan API `http://127.0.0.1:3000/api` berhasil. Alur refund
manual masih perlu dicoba di HP.
Langkah uji, konfigurasi, dan penerapan migration tersedia di
[panduan pembatalan dan refund](PEMBATALAN_REFUND_V1.md).

## Uji manual Tahap 2B — 3 Desember 2026

Pengguna mengonfirmasi putaran uji manual pada HP Android dan web admin di sesi
Midtrans Sandbox dengan data uji. Nginx meneruskan endpoint pembayaran melalui
ngrok. Pemeriksaan alamat publik memberi HTTP 200 untuk halaman kembali dan HTTP
404 untuk `/login`.

| Skenario | Hasil yang dikonfirmasi pengguna |
| --- | --- |
| Midtrans BCA Virtual Account | Pembayaran Sandbox berhasil. Notification Log menampilkan `settlement` dengan HTTP 200 dan reservasi sudah terkonfirmasi di web admin sebelum pemeriksaan status manual. |
| Kembali ke aplikasi | Tombol **Buka aplikasi Wisma Binangkit** membuka pesanan yang sama. Pembayaran berhasil tampil dan tombol bayar hilang. |
| Pemasukan | Nominal Midtrans tercatat sekali pada periode tanggal checkout. Membuka ulang pesanan dan memuat ulang halaman tidak menambah pemasukan. |
| Transfer manual | Bukti uji diunggah dan status **Bukti sedang diperiksa** tampil. Admin menyetujui bukti, reservasi terkonfirmasi, dan nominal manual tercatat sekali. |

Putaran ini menggunakan Sandbox. Rollout serta transaksi produksi masih perlu
diverifikasi. Lihat [panduan Tahap 2B](TAHAP_2B_PEMBAYARAN.md).

## Pemeriksaan tautan kembali pada HP — 2 Desember 2026

Waktu pemasangan pada HP menunjukkan APK pukul 15.43, sebelum build yang memuat
handler kembali. Android melaporkan `No activity found` untuk alamat tersebut.
Pada alur pengguna, browser mengarahkan pengguna ke Play Store dan menampilkan
Item tidak ditemukan. Fallback Android Intent sekarang mengarah ke bagian
petunjuk di Finish URL yang dikonfigurasi pada backend.

APK dengan handler berhasil dipasang sebagai pembaruan. Android sekarang
menemukan `PaymentReturnActivity`, dan uji intent langsung pada HP membuka
`MainActivity` dengan `Status: ok`. Dua tes backend terkait fallback dan
validasi Finish URL lulus. Ketukan dari browser setelah checkout belum diperiksa
pada putaran tersebut.

## Tombol buka aplikasi setelah Snap — 2 Desember 2026 (sebelumnya)

Halaman kembali menampilkan **Buka aplikasi Wisma Binangkit** setelah pengguna
menekan OK di Snap. Tautan memakai Android Intent dengan tujuan paket aplikasi
Wisma Binangkit. APK menangani alamat tetap `wismabinangkit://payment/return`
dan membuka tugas aplikasi seperti saat mengetuk ikon dari layar utama. Detail
yang masih terbuka memakai refresh status saat aplikasi kembali aktif. Jika
proses sudah ditutup Android, pengguna bisa membuka kembali pesanan dari Riwayat.
Aplikasi terbaru disediakan sebagai cara manual jika browser memblokir tautan.

Tes pembayaran backend lulus 33/33, termasuk tujuan tetap pada tombol dan halaman
kembali dengan query manipulasi. Dua tes Flutter terkait resume lulus. Lint pada
route dan tes lulus. APK debug berhasil dibangun dan manifest di dalamnya memuat
handler browser untuk path yang tepat. Tampilan diperiksa pada 320×640 dan 390×844.
Kebijakan tool menolak perintah pemasangan APK dan pembukaan browser pada HP.
Perilaku ketukan di perangkat masih menunggu pengujian manual. Cara uji ada di
[panduan alur kembali](ALUR_KEMBALI_MIDTRANS.md).

## Alur kembali Snap — 27 November 2026 (sebelumnya)

Checkout lama tidak mengirim callbacks.finish sehingga mengikuti Finish URL
dashboard/default; pada HP pengguna tujuannya example.com. Route return sudah
ada tetapi belum dihubungkan. Transaksi Rp200.000 pada akun sintetis diperiksa
melalui backend: PAID, reservasi Selesai (terkonfirmasi pada kontrak lama), tanpa
needs_review. Ini bukti backend terpisah dari screenshot; tidak menganggap query
atau tulisan Payment successful otomatis mengubah status.

Backend kini mengirim callbacks.finish dari MIDTRANS_FINISH_URL, dengan fallback
origin AUTH_URL jika variabel kosong. URL dibatasi ke route yang diimplementasikan,
tanpa query/credential/fragment; invalid config tidak memakai placeholder. Contoh
environment diperbarui dan file sandbox lokal diisi nonrahasia:
`http://127.0.0.1:3109/api/payments/midtrans/return`. Credential tidak diubah.
Gunakan alamat tersebut pada Sandbox → Snap Preference → System Settings →
Redirection URL → Finish URL. API mengesampingkan dashboard untuk checkout baru.

Halaman return memberi petunjuk Aplikasi terbaru → Wisma Binangkit → Periksa
status. Belum ada App Link/deep link sehingga tidak menjanjikan pembukaan aplikasi
otomatis. Halaman mengabaikan seluruh query, tidak membaca DB, dan tidak memuat
detail reservasi. Android memakai refresh lifecycle/polling bersama pada detail
ID sama, ditambah pesan Menunggu verifikasi pembayaran untuk PENDING. Lunas dari
backend menghilangkan tindakan membayar ulang. Tidak ada perubahan hold, snapshot,
idempotensi, ledger, jalur manual, dependency, atau skema.

| Pemeriksaan pekerjaan ini | Hasil aktual |
|---|---|
| Tes pembayaran/backend | **33/33** lulus, DB sementara/provider tiruan |
| Flutter analyze / seluruh tes | Bersih / **67/67** lulus |
| Build web / tes build produksi | Berhasil / **13/13** lulus |
| ESLint / TypeScript | 0 error, 3 warning foto img lama / lulus |
| APK debug API http://127.0.0.1:3000/api | Berhasil; `tamu_mobile/build/app/outputs/flutter-apk/app-debug.apk` |
| Sandbox nyata terpisah Rp200.000 | Simulator BCA menampilkan Payment successful; replay sesi lunas sama lalu klik Return to merchant’s page berhasil menuju handler return aktual, tidak ke example.com |
| HP | Terputus dari ADB sebelum uji browser return; OK, Recent Apps dan resume APK terbaru di perangkat belum diperiksa |

Tes redirect palsu/berulang membuktikan HTML tidak merefleksikan parameter, payment
row/ledger tidak berubah dan detail tetap memerlukan autentikasi. Tes Flutter
resume PENDING → PAID menjaga ID/tenggat serta tidak membuka atau menciptakan
checkout lagi. Driver desktop awal mencari label OK, kemudian diperbaiki mengikuti
label Return to merchant’s page; tidak ada pembayaran tambahan untuk replay.

Port/cache/DB tes terpisah dari server pengguna. Handler GET actual dipakai pada
replay loopback 3112; route Next.js juga diuji suite HTTP. Sandbox nyata ini tidak
membuktikan webhook internet atau launcher Android. Panduan konfigurasi dan uji
HP: [ALUR_KEMBALI_MIDTRANS.md](ALUR_KEMBALI_MIDTRANS.md).

## Credential diterima dan Snap nyata terbuka — 27 November 2026 (sebelumnya)

Setelah credential diperbarui pengguna, probe menghasilkan Core HTTP 200 dengan
JSON `status_code: "404"`, dan Snap HTTP 400 validasi. Label UNEXPECTED_RESPONSE
pada Core berasal dari checker yang sebelumnya hanya menerima HTTP 404.
Checker kini membaca status JSON juga, tetap menolak auth/permission dan respons
yang tidak sesuai. `npm run test:sandbox-check` **4/4 lulus**; probe nyata kini
exit 0. Tidak perlu menganggap HTTP 200/404 JSON sebagai penolakan credential.

Verifikasi tambahan memakai backend port **3112**, database/akun sintetis serta
cache terpisah dari sesi pengguna. Satu reservasi uji dibuat, harga snapshot
Rp400.000 dipakai untuk Snap nyata, token/URL tersimpan dan respons API 200
mengirim checkout kepada pemilik. Pembacaan status sebelum memilih metode serta
aksi lanjut mempertahankan URL, payment ID, reservasi, snapshot dan tenggat awal.

Halaman **Snap Sandbox nyata berhasil dimuat di Edge headless**, viewport
420×900. Screenshot memperlihatkan label TEST, total Rp400.000, tenggat sekitar
15 menit, serta pilihan virtual account BCA, BNI dan Permata. Hasil ini berbeda
dari provider tiruan: layanan Midtrans asli dihubungi dan halaman checkout asli
dibuka. Tidak ada metode dipilih, VA dibuat/dibayar, settlement, atau webhook
yang diuji pada putaran tersebut. HP terdeteksi ADB tetapi launcher Flutter/
browser Android belum diverifikasi pada putaran ini.

Lingkungan port 3112 dan database uji milik pemeriksaan dibersihkan setelah
selesai. Credential, URL checkout lengkap dan token tidak dicetak atau dimasukkan
ke dokumentasi. Tidak ada reset database aplikasi atau penghapusan pesanan pengguna.
Saat pemeriksaan akhir, sesi lama port 3109 sudah tidak berjalan dan file akun
sesinya tidak tersedia; pemeriksaan ini tidak mengirim perintah penghentian ke
sesi tersebut. Jalankan sesi sandbox baru dengan credential terbaru untuk uji HP.

Perubahan tambahan hanya checker/helper klasifikasi, empat tes unit, package
script dan dokumentasi. Tidak ada perubahan Flutter, dependency, atau migration
pada putaran ini. Hasil 66 tes Flutter/build APK pada pekerjaan sebelumnya tetap
catatan sebelumnya; tidak dijalankan ulang untuk perubahan checker Node.

Rincian dan langkah berikutnya:
[DIAGNOSIS_CHECKOUT_MIDTRANS.md](DIAGNOSIS_CHECKOUT_MIDTRANS.md).

## Diagnosis awal pembukaan Snap — 27 November 2026 (sebelum credential diperbarui)

Kegagalan sebelum browser berhasil ditelusuri pada lingkungan sandbox pengguna.
Intent sudah tersimpan, tetapi token dan URL checkout belum tersedia. Credential
lokal terisi dan environment sandbox aktif; probe langsung Snap tanpa order/nominal
ditolak **HTTP 401**, demikian pula GET Status. Login akun sintetis pada backend
pengguna port 3109 berhasil 200; API status milik pemilik mengembalikan HTTP aplikasi
503 dengan `STATUS_AUTH_REJECTED`, stage `status_read`, dan HTTP provider 401.
Backend menjangkau provider tetapi otorisasi credential yang dipakai ditolak.

Tidak ada bukti bahwa webhook atau konfigurasi launcher Android menyebabkan
kegagalan awal. Pesan lama berasal dari adapter create backend; kode lama meratakan
error provider dan tidak menyimpan HTTP awal percobaan HP. Belum diketahui dari
file lokal apakah nilai credential salah salin, Key Name, expired/revoked, atau
milik environment/merchant lain. Jangan mengklaim rincian tersebut sudah terbukti.

Perbaikan backend mempertahankan HTTP provider dan membedakan auth 401, izin 403,
validasi, timeout/jaringan, respons 201 tidak sah, hasil ambigu dan gagal persist.
Error provider tidak memakai HTTP 401 sesi tamu. Correlation ID/tahap ditambahkan
ke log terpilih dan respons; tidak mencetak key, Authorization/JWT, payload provider,
token atau URL checkout. Penolakan create pasti dibedakan dari UNKNOWN melalui
status persiapan/kode gangguan tanpa menambah skema. Retry mempertahankan intent.

GET Status 404 sebelum memilih metode kini **mempertahankan URL/status Snap yang
sudah valid**, tanpa regenerasi token. Pemulihan create order sama hanya untuk
intent tanpa URL, dengan lease/backoff, tenggat awal dan batas sisa hold yang sama.
Hasil ambigu sebelumnya tidak berubah menjadi penolakan pasti hanya karena
pemeriksaan berikutnya gagal. Tidak memperpanjang hold yang telah lewat.

Android membedakan kegagalan API dan launcher. URL yang sudah tersedia dibuka
langsung tanpa POST create tambahan. Launcher false/exception menawarkan
**Coba buka lagi** pada sesi sama; exception platform disamarkan agar URL tidak
bocor. Lanjutkan tetap tersedia pada intent otomatis yang layak dibayar setelah
error, tanpa menawarkan jalur lain ketika hasil belum pasti. Polling bersama,
P1/P2/router, snapshot, manual/upload dan bukti privat dipertahankan.

| Pemeriksaan aktual pekerjaan ini | Hasil |
|---|---|
| Probe otorisasi nyata `npm run sandbox:check` | **Terhalang: Core 401, Snap 401**, exit 1; tanpa order/nominal, tidak menciptakan checkout |
| Backend aktif port 3109 | Login sintetis 200; API status 503 / provider 401 dengan correlation ID, tidak ada checkout URL |
| Regresi launcher gagal → retry URL sama sebelum patch UI | Gagal, membuktikan tindakan retry sebelumnya tidak tersedia |
| `npm run test:payments` | **32/32 lulus**, provider HTTP tiruan dan DB sementara |
| `npm run test:integration` / `test:pricing` | **10/10** / **17/17** lulus |
| Build web terisolasi / `test:production` | Build berhasil / **13/13** lulus |
| ESLint / TypeScript / Prisma validate | 0 error, 3 warning `<img>` lama / lulus / valid |
| `flutter analyze --no-pub` | Bersih |
| `flutter test --no-pub --reporter expanded` | **66/66 lulus**, termasuk regresi P1/P2/router dan empat kasus pemulihan pembayaran baru |
| APK debug API `http://127.0.0.1:3000/api` | Berhasil; `tamu_mobile/build/app/outputs/flutter-apk/app-debug.apk` |

Tidak ada dependency/migration baru. Main tsconfig, credential, data aplikasi dan
server sandbox pengguna dipertahankan; tidak dilakukan reset atau penghapusan
pesanan. Pemeriksaan live menggunakan akun/DB sintetis yang sudah ada dan tidak
menciptakan transaksi. Tes memakai cache/tsconfig `.tmp/next-checkout-tests`
terpisah agar tidak menimpa `.next-pp-test` sesi pengguna. Isolasi pertama sempat
gagal karena alias pada tsconfig sementara; helper diperbaiki dengan baseUrl
eksplisit dan seluruh suite pembayaran/fondasi/harga kemudian lulus.

File utama: `lib/midtrans.ts`, `lib/payment-service.ts`, `lib/payment-view.ts`,
helper/route API pembayaran, `payment_actions.dart`, parser pembayaran/Dio,
script `sandbox:check`, serta tes backend/Flutter. Panduan
[DIAGNOSIS_CHECKOUT_MIDTRANS.md](DIAGNOSIS_CHECKOUT_MIDTRANS.md) memuat alur bukti,
kode error, probe konfigurasi, pemulihan dan uji HP.

**Checkout Sandbox nyata belum terbukti terbuka di HP**, karena otorisasi masih
401. Perlu Server Key Sandbox aktif yang benar beserta izin Snap Checkout Write/
Core API Read, lalu reload backend terencana dan uji APK. Nilai key tidak diminta
di chat. Build/tes tiruan bukan bukti pembukaan checkout atau pembayaran nyata.
Pengaturan webhook publik tetap tahap uji terpisah setelah checkout tersedia.

## Perbaikan navigasi Android — 27 November 2026 (sebelum diagnosis Snap)

Assertion `!keyReservation.contains(key)` berhasil direproduksi dengan
`WismaBinangkitApp` dan router asli pada Flutter 3.44.4/Dart 3.12.2 serta
go_router 14.8.1 (constraint pubspec ^14.6.2). Urutannya: katalog → detail unit →
Pesan Unit → konfirmasi → buka detail pesanan. Root Navigator memuat shell
katalog, dua halaman root, lalu shell yang sama lagi dengan **Page key identik**.
Penyebab yang dibuktikan adalah perpindahan push keluar/masuk ShellRoute pada
konfigurasi tersebut. Bukan key ID reservasi atau duplikasi key widget formulir.
Urutan persis kejadian awal pengguna di HP belum dikonfirmasi.

Route `/riwayat/:idReservasi` kini berada di root Navigator, mengikuti pola detail
unit dan formulir. URL/ID tetap. Detail tampil penuh dengan Back; tab tersedia
kembali setelah Back. Push tetap mempertahankan formulir/daftar sebelumnya.
Key bawaan go_router dipertahankan, tanpa UniqueKey, penonaktifan assertion,
penggantian seluruh push menjadi go, atau upgrade dependency.

Tes tambahan juga membuktikan router sebelumnya dibuat ulang ketika state profil
berubah. Provider sekarang mempertahankan instance GoRouter, memperbarui redirect
melalui auth listenable dan pembacaan state terbaru, serta membersihkan router/
listenable saat provider dibuang. Logout/login tetap mengubah akses dengan benar.

| Pemeriksaan pada pekerjaan ini | Hasil aktual |
|---|---|
| Tes reproduksi sebelum perubahan router | Dua tes gagal: assertion Navigator pada alur keluar/masuk shell, dan pergantian instance router saat update profil |
| `flutter analyze --no-pub` | Bersih |
| `flutter test --no-pub --reporter expanded` | **62/62 lulus**: 54 regresi yang sudah ada dan 8 tes router asli baru |
| Cakupan router baru | Konfirmasi manual/otomatis → detail → Back dengan State sama; katalog/Riwayat/pindah tab; callback berulang; push ID sama dengan key berbeda; poll/resume checkout tiruan; profil/logout/login; bangun ulang aplikasi dengan data API sintetis |
| Build APK debug API `http://127.0.0.1:3000/api` | Berhasil; `tamu_mobile/build/app/outputs/flutter-apk/app-debug.apk` |
| HP Samsung SM A075F / Android 16 | Terdeteksi ADB. Pemasangan APK dan uji navigasi perangkat belum dilakukan pada putaran ini; perangkat sedang dipakai dan waktu uji menunggu konfirmasi pengguna |

Satu tes UI baru sempat gagal karena pilihan pembayaran belum dibangun di luar
viewport ListView. Tes diperbaiki agar menggulir ke komponen; seluruh suite kemudian
lulus. Tidak ada perubahan UI pembayaran untuk mengatasi masalah fixture tersebut.
Peringatan kompatibilitas mendatang Gradle/AGP/Kotlin/KGP tetap ada pada build.

Perubahan kode produksi tahap ini hanya `tamu_mobile/lib/config/router.dart`;
regresi berada di `tamu_mobile/test/reservation_flow_test.dart`. Backend, skema,
data aplikasi, credential dan server sandbox pengguna tidak diubah. Hold 15 menit,
tenggat, ID, snapshot, persetujuan harga, pengingat/polling, P1/P2, pemulihan upload,
bukti privat dan jalur manual/Midtrans dipertahankan. Tes launcher/resume tiruan
tidak membuktikan checkout/webhook Midtrans nyata atau pemulihan seluruh stack
setelah Android mematikan proses. Tes backend tidak dijalankan ulang pada perubahan
router ini.

Reproduksi, pasangan Page yang bertabrakan, batas verifikasi dan langkah uji HP:
[PERBAIKAN_NAVIGASI_ANDROID.md](PERBAIKAN_NAVIGASI_ANDROID.md).

## Tahap 2B — 26 November 2026 (catatan implementasi sebelumnya)

Midtrans **Snap sandbox** telah diimplementasikan pada backend, Android, dan
monitor pembayaran admin. Fitur default tidak aktif dan adapter menolak mode
produksi. Jalur manual tetap tersedia; satu reservasi mempunyai satu pilihan
jalur/intent tetap agar bukti yang diperiksa dan tagihan otomatis tidak berjalan
bersamaan. Belum ada transaksi sandbox nyata yang dibuktikan pada pekerjaan ini.

Backend menyimpan intent sebelum jaringan, menggunakan order provider stabil,
lease/backoff database, dan nominal snapshot reservasi. Timeout, respons hilang,
atau persistensi gagal dipulihkan pada identitas yang sama, tanpa mengulang hold.
Signature memakai Signature Secret Key terpisah sesuai Access Keys terbaru;
GET Status berotorisasi Server Key menjadi sumber status kanonik. Notifikasi
duplikat/tidak berurutan tidak menggandakan pemasukan atau menurunkan PAID.

Hold tetap 15 menit dari reservasi awal. Expiry Snap ditambatkan ke tenggat awal,
bukan waktu membuka browser. GET Status 404 sebelum memilih metode bukan gagal.
Settlement memeriksa waktu bayar dan ketersediaan dengan lock unit. Dana terlambat,
slot teralokasi ulang, atau kondisi ambigu dicatat sebagai perlu pemeriksaan,
tanpa mengambil slot tamu lain atau menjalankan refund otomatis.

Android memilih transfer manual atau Snap dari detail ID pesanan yang sama.
Snap dibuka lewat browser eksternal; Back/resume hanya membaca status backend.
Tidak ada timer baru. Pengingat ringkas, polling bersama, rincian malam P2,
validasi checkout dan persetujuan perubahan harga P1 tetap dipertahankan.
Pesanan lunas, bukti sedang diperiksa, dan hold lewat tidak mengajak membayar ulang.

Admin mendapat monitor `/pembayaran/transaksi`, filter pemeriksaan dan pemeriksaan
status. Ledger tunggal mencatat pemasukan manual/otomatis tepat sekali, termasuk
dana PAID yang masih perlu diperiksa. Basis periode laporan tetap tanggal checkout.
`Selesai` lama dipetakan ke **Terkonfirmasi/lunas**, bukan selesai menginap;
waktu pembayaran historis yang tidak tersedia tetap kosong.

### Hasil aktual pekerjaan Tahap 2B

Seluruh suite backend berikut memakai database sementara terpisah. Tes pembayaran
memakai provider HTTP tiruan, bukan transaksi sandbox Midtrans nyata.

| Pemeriksaan yang dijalankan | Hasil |
|---|---|
| `npm run test:payments` | 27/27 lulus; nominal/pemilik, signature baru/lama, 10 create bersamaan, retry/respons putus/persist gagal, webhook duplikat/bersamaan/tidak berurutan, fraud, expiry/settlement terlambat, persaingan jalur, pemasukan sekali, legacy dan migration tanpa drift |
| `npm run test:integration` | 10/10 lulus; fondasi termasuk konkurensi, idempotensi dan bukti privat |
| `npm run test:pricing` | 17/17 lulus; tarif/snapshot/persetujuan ulang |
| `npm run test:storage` | 1/1 lulus |
| `npm run test:dev` | 2/2 lulus; startup/restart routing |
| `npm run test:login` | 8/8 lulus |
| `npm run test:edge` | 3/3 lulus; profil Edge sementara |
| `npm run build:test`, `npm run test:production` | Build web terisolasi berhasil; 13/13 tes build produksi lulus |
| `npm run lint` | 0 error; 3 warning `<img>` yang sudah ada pada foto unit |
| `npx tsc --noEmit`, `npx prisma validate` | Lulus; Prisma Client juga berhasil di-generate |
| `flutter analyze --no-pub` | Bersih |
| `flutter test --no-pub --reporter expanded` | 54/54 lulus; 45 regresi sebelumnya dan 9 kasus pembayaran, termasuk 320/teks 200%, semantics, resume/ID/tenggat tetap, kegagalan jaringan dan browser tiruan |
| `flutter build apk --debug --no-pub --dart-define=API_BASE_URL=http://127.0.0.1:3000/api` | APK final berhasil, `tamu_mobile/build/app/outputs/flutter-apk/app-debug.apk` |
| `npm run sandbox:local -- --smoke` | Sesi sintetis/DB/server siap lalu dibersihkan |
| Monitor admin melalui Edge headless | Halaman semua transaksi dan filter pemeriksaan diperiksa pada 1440×1000 dengan data sintetis; tidak ada overflow horizontal halaman |

Ringkasan pemeriksaan dan lokasi APK juga dicatat pada
[panduan Tahap 2B](TAHAP_2B_PEMBAYARAN.md#pemeriksaan-dan-keterbatasan).
Pemeriksaan visual web tersebut tidak membuktikan Snap atau aksesibilitas HP.

### Dependency, migration dan penerapan

- Dependency langsung baru hanya `url_launcher ^6.3.3` pada Flutter, beserta plugin
  platform transitif. Backend memakai fetch Node dan dependency yang sudah ada.
- Migration additive `20261126000000_midtrans_sandbox` menambah `payment_attempts`,
  constraint/index, serta backfill manual untuk data lama yang memenuhi syarat.
  Nilai reservasi/snapshot tidak diubah; waktu bayar lama tidak direka.
- Migration diuji pada DB sementara, termasuk preservasi data dan drift Prisma.
  **Database aplikasi belum dimigrasikan**. Backup/restore uji dan `migrate deploy`
  pada target aplikasi harus dilakukan sebelum menjalankan backend baru ini.
- `.env` pengguna tidak diubah; contoh konfigurasi tanpa rahasia ada di
  `admin_web/.env.example`. Server development pengguna tidak dihentikan.
- Script sandbox menyediakan data sintetis di port 3109, berbeda dari port 3000
  aplikasi. Build/tes memakai `.next-pp-test`; jalankan bergantian dengan sesi ini.

Credential Midtrans belum tersedia; tidak ada endpoint HTTPS publik/tunnel yang
dibuka. Nginx tidak tersedia di PATH untuk `nginx -t`, dan ADB tidak mendeteksi HP
pada putaran ini. Pembukaan Snap nyata, simulator VA, webhook internet, APK final
di HP, Back/resume browser nyata dan TalkBack belum diverifikasi. APK/debug build
tidak menghapus kebutuhan pengujian tersebut. Peringatan kompatibilitas mendatang
Gradle/AGP/Kotlin/KGP masih ada.

Panduan konfigurasi, webhook terbatas, uji HP/simulator, backup, rollout dan
rollback ada di [TAHAP_2B_PEMBAYARAN.md](TAHAP_2B_PEMBAYARAN.md).
`adb reverse` hanya menghubungkan HP ke backend lokal; webhook Midtrans tetap
memerlukan HTTPS publik. Produksi/metode selain VA sandbox, resolusi/refund,
perubahan jadwal, promo, RabbitMQ, push, serta check-in/check-out masih backlog.

## Dua P2 UX reservasi Android — 26 November 2026 (catatan sebelum 2B)

Dua P2 UX reservasi Android selesai pada implementasi. Ringkasan tanggal, malam,
subtotal, dan total tetap terlihat sebelum konfirmasi; nominal dipusatkan pada
ringkasan. Material ExpansionTile “Lihat rincian tarif per malam” membuka/menutup
seluruh tanggal dan tarif lokal tanpa API atau create tambahan. Perbandingan
malam berubah tetap berada di luar rincian tertutup, termasuk ketika total sama.
Riwayat menggunakan komponen yang sama tanpa accordion/kartu bersarang.

Pemilih checkout menggunakan DateUtils dan batas minimum hari setelah check-in.
Checkout dinonaktifkan sebelum check-in dipilih. Input manual tanggal yang sama
atau lebih awal ditolak oleh date picker. Jika check-in menginvalidasi checkout,
checkout dikosongkan dan petunjuk memilih ulang diumumkan melalui live region.
Checkout yang masih sah dipertahankan. Setiap perubahan tanggal membersihkan
penawaran lama; konfirmasi dan nominal menunggu penawaran terbaru berhasil.
Batas akhir checkout mencakup hari setelah check-in terakhir pada kalender;
durasi maksimum yang dapat dipilih tidak melampaui MAX_NIGHTS=366 pada backend.

Pemeriksaan otomatis terbaru: Flutter analyze bersih; seluruh 45/45 tes lulus
(10 kasus P2 baru serta regresi P1/pengingat ringkas). Masa inap 1/60 malam,
lebar 320/teks 200%, label aksesibilitas, perbandingan total berubah/tetap,
input checkout tidak sah, check-in berubah, batas kalender, penawaran gagal,
dan buka/tutup tanpa permintaan baru diuji dengan data tiruan. Satu tes lama
disesuaikan agar menunggu posisi gulir selesai sebelum mengetuk persetujuan.
APK debug berhasil dibangun dengan API http://127.0.0.1:3000/api.

APK terbaru juga dipasang sebagai pembaruan pada Samsung SM A075F/Android 16.
Pemeriksaan fisik memakai penawaran nyata 20–23 Desember (tiga malam), tanpa
mengonfirmasi reservasi baru: checkout nonaktif sebelum check-in, minimum
checkout 21 Desember dan tanggal sebelumnya nonaktif, ringkasan/subtotal/total,
buka/tutup seluruh malam 20–22, serta checkout lama dikosongkan saat check-in
diubah menjadi 23 Desember diperiksa. Penawaran lama hilang dan petunjuk muncul.
Teks 200% serta Back dari detail/katalog/unit/reservasi diperiksa. Mode malam
sistem sempat diuji; aplikasi tetap memakai tema terang yang sudah ada, bukan
dukungan tema gelap baru. Font dan mode malam dikembalikan ke 1.0/no.

Pengingat/detail pesanan Menunggu Konfirmasi yang sudah ada menampilkan “Bukti
sedang diperiksa”. Ini tidak membuktikan proses upload pada putaran ini.
Belum diuji di HP: 60 malam, perubahan harga nyata, pembayaran aktif/upload,
expiry tepat waktu, TalkBack dan keseluruhan putaran gabungan. Lebar 320 dan
kasus tersebut yang tercakup tes widget tetap dibedakan dari bukti perangkat.

Tidak ada perubahan backend, database, dependency, atau migration. Hold,
idempotensi, penguncian, snapshot, pemulihan ID/upload, polling bersama,
checkout eksklusif, bukti privat, dan persetujuan harga P1 dipertahankan.
Tes backend historis tidak dijalankan ulang; perilaku produksi tidak diklaim.
Peringatan kompatibilitas mendatang Gradle/AGP/Kotlin/KGP masih ada.

Putaran uji HP gabungan P2/P1 (pembayaran aktif, unggah, expiry, Back, TalkBack)
tersedia pada [UX_RESERVASI_P1.md](UX_RESERVASI_P1.md). Hasil pemeriksaan fisik
dibedakan dari tes otomatis pada panduan tersebut. Lokasi APK tetap
`tamu_mobile/build/app/outputs/flutter-apk/app-debug.apk`.
Midtrans, refund, perubahan jadwal, promo, dan RabbitMQ tetap tahap berikutnya.

## Pengingat pesanan ringkas — 26 November 2026

Penyajian pesanan aktif Android diringkas menggunakan skill Impeccable dan konteks
produk yang sudah ada. Katalog menampilkan paling banyak satu pengingat setelah
sapaan: satu pesanan membuka ID yang sama, beberapa pesanan membuka Riwayat
terfilter, dan tanpa pesanan aktif tidak ada ruang panel. Paragraf teknis berulang
dihilangkan. Badge Material pada navigasi Riwayat menghitung pembayaran yang masih
berlaku untuk akun login.

Tahap pembayaran Pesan Unit memakai satu ringkasan unit, tanggal/malam, nomor,
status, total, dan tenggat backend; dilanjutkan rincian malam, instruksi transfer,
serta unggah bukti tanpa kartu total/pesanan ganda. Cari tanggal lain mempertahankan
satu pengingat pesanan sebelumnya. Tanggal yang cocok mengarahkan ke ID yang
dikenali. Menunggu Konfirmasi memakai teks “Bukti sedang diperiksa”/“Lihat detail”
tanpa tenggat atau ajakan membayar. Hold lewat tidak dihitung sebagai pembayaran
aktif; UI tidak membatalkan, menghapus, atau memperpanjang pesanan.

Provider inbox dipakai bersama katalog, reservasi, dan Riwayat. Satu polling
foreground 10 detik menggantikan timer per halaman; permintaan yang masih berjalan
tidak ditumpuk. Satu timer bersama mengikuti tenggat terdekat untuk menyembunyikan
ajakan pembayaran saat kedaluwarsa, tanpa menulis status backend. Data yang sudah
ada tetap ditampilkan saat refresh/gagal jaringan; akses pesanan tetap tersedia
saat daftar unit gagal. Cache akun sebelumnya tidak ditampilkan saat akun berubah.

| Pemeriksaan terbaru | Hasil |
|---|---|
| `flutter analyze --no-pub` | Bersih |
| `flutter test --no-pub --reporter expanded` | 35/35 lulus, termasuk regresi P1 dan 11 kasus baru |
| Widget: nol/satu/beberapa, ID sama tanpa create, status review/expired, badge akun, polling tunggal, kegagalan jaringan | Lulus dengan repository tiruan |
| Widget: lebar 320, teks 200%, label semantics dan target sentuh Android | Lulus |
| Build APK debug, API `http://127.0.0.1:3000/api` | Berhasil |
| Samsung SM A075F, Android 16 | APK dipasang sebagai pembaruan; katalog tanpa pesanan aktif, Riwayat, teks 200%, force-stop/buka kembali dengan sesi tetap tersimpan diperiksa |
| HP: satu/beberapa pembayaran aktif, status pemeriksaan bukti, expiry tepat waktu, TalkBack, alur upload | Belum diperiksa pada data nyata; tidak dibuat pesanan baru untuk pemeriksaan visual ini |

Ukuran teks HP dikembalikan ke 100% setelah pemeriksaan. Pemeriksaan screenshot
tidak membuktikan seluruh gejala kedipan/performa hilang; observasi 30–40 detik
dan TalkBack tetap ada pada panduan manual. Navigasi kembali/pemulihan ID sudah
diuji otomatis; gesture Back Android dalam alur pembayaran masih perlu uji manual.

Tidak ada perubahan backend, database, dependency, atau toolchain Android pada
tahap ini. Tidak ada migration. Tes backend historis di bawah tidak dijalankan
ulang. Aturan fondasi/harga dan pemberitahuan harga berubah tetap dipertahankan.
Build masih memberi peringatan kompatibilitas mendatang Gradle/AGP/Kotlin/KGP.
APK: `tamu_mobile/build/app/outputs/flutter-apk/app-debug.apk`.
Panduan lengkap dan lokasi source: [UX_RESERVASI_P1.md](UX_RESERVASI_P1.md).
Dua backlog P2 serta Midtrans/refund/perubahan jadwal/kupon/RabbitMQ tetap ditunda.

## Koreksi kedipan — 26 November 2026

Pengguna melaporkan tampilan seperti refresh/kedip tanpa disentuh. Satu sumber
kedipan direproduksi melalui widget test: ketika daftar pesanan kosong dipoll
setiap 10 detik, panel loading muncul sebentar lalu hilang dan menggeser katalog.
Koreksi pada ActiveReservationsPanel membedakan loading pertama dengan refresh
berbekal hasil sebelumnya. Cache kosong kini tetap tersembunyi selama polling;
loading pertama, pesan gagal, serta pembaruan status backend tetap tersedia.

Tiga tes regresi ditambahkan untuk posisi katalog selama polling kosong,
loading pertama, dan pemutakhiran pesanan yang sudah tampil. Tes kedipan gagal
sebelum koreksi dan lulus sesudahnya. Seluruh tes Flutter 24/24 lulus, analisis
statis bersih, dan APK debug USB berhasil dibangun ulang. Tidak ada perubahan
interval polling, request pembuatan reservasi, backend, dependency, atau database.
Tes backend yang tercatat pada bagian 25 November tidak dijalankan ulang untuk
koreksi tampilan ini.

Log I/VRI yang dilaporkan merupakan log berlevel informasi dan bukan bukti
exception Flutter. ADB belum mendeteksi HP saat pemeriksaan ini sehingga koreksi
belum diverifikasi secara visual pada perangkat pengguna. Hasil tes widget tidak
dianggap membuktikan seluruh gejala fisik telah hilang.

Uji manual tambahan: dengan akun tanpa pesanan aktif, biarkan katalog terbuka
30–40 detik. Panel Memeriksa pesanan aktif tidak boleh muncul-hilang setiap
10 detik dan posisi konten harus tetap. Bila masih berkedip, catat halaman dan
intervalnya agar penyebab lain dapat ditelusuri.

## Tiga P1 UX reservasi — 25 November 2026

Tiga P1 UX reservasi tamu telah diimplementasikan sesuai prioritas pengguna:

- Konfirmasi eksplisit dengan penjelasan pembuatan pesanan dan hold 15 menit
  sebelum tombol. Setelah berhasil, nomor, status, dan tenggat dari backend
  ditampilkan; pembukaan ulang tidak membuat tenggat baru.
- Panel Pesanan Anda tersedia pada katalog dan halaman reservasi. Referensi
  pesanan dipulihkan dari API akun dan terpisah dari penawaran tanggal baru.
  Lanjutkan pesanan membuka detail ID yang sama. Respons konfirmasi terputus
  dapat dipulihkan melalui daftar API tanpa konfirmasi ulang. Status dimuat
  ulang saat resume, kembali dari detail, dan polling pada panel yang terlihat.
- Pemberitahuan harga berubah berada sebelum rincian dan persetujuan. Tarif lama
  dan terbaru ditandai berdasarkan tanggal, termasuk saat total tetap sama.
  Persetujuan kedua tetap eksplisit dan idempotency key dipertahankan.

Perubahan dibatasi Flutter, pengujian dan dokumentasi. Tidak ada perubahan API,
skema, dependency, pembatalan otomatis, atau perubahan jadwal. Aturan harga,
snapshot, hold, checkout eksklusif, locking/idempotensi dan bukti privat tetap
menggunakan implementasi backend yang ada. Working tree pengguna dipertahankan;
tidak ada commit atau reset database aplikasi.

Pemeriksaan pada tahap ini:

| Pemeriksaan | Hasil |
|---|---|
| Flutter analyze --no-pub | Bersih, tidak ada issue |
| Flutter test --no-pub | 21/21 lulus; termasuk 11 tes P1 baru |
| Regresi backend test:integration | 10/10 lulus, database sementara terpisah |
| Regresi backend test:pricing | 17/17 lulus, database sementara terpisah |
| Build APK debug --no-pub | Berhasil; API USB 127.0.0.1:3000/api |
| Teks panjang dan skala teks 200%, lebar 320 | Lulus dalam widget test pada halaman reservasi/detail |
| Navigasi kembali, lifecycle resume, rekonstruksi aplikasi | Lulus dalam widget test dengan data backend tiruan |
| Visual, TalkBack, gesture Android, force-stop nyata | Belum terverifikasi; ADB tidak mendeteksi perangkat |

Rekonstruksi widget dan simulasi lifecycle tidak dianggap bukti force-stop nyata
pada HP. Build masih memberi peringatan kompatibilitas mendatang untuk Gradle
8.12.0, AGP 8.9.1, Kotlin 2.1.0 dan penggunaan KGP/plugin; upgrade toolchain tidak
dimasukkan ke perubahan UX ini.

Dua P2 tetap menjadi backlog: ringkasan/rincian tagihan panjang yang dapat dibuka,
serta pembatasan checkout pada pemilih tanggal. Penyesuaian pembungkusan teks
yang diperlukan untuk P1 tidak mengubah kedua perilaku tersebut.

Panduan pengujian HP dan lokasi perubahan ada pada
[UX_RESERVASI_P1.md](UX_RESERVASI_P1.md). Konteks produk bersama tersedia pada
[PRODUCT.md](../PRODUCT.md) dan konteks Android pada
[tamu_mobile/PRODUCT.md](../tamu_mobile/PRODUCT.md). Seluruh uji manual Tahap 2A
dan keberhasilan ulang reset password di HP masih memerlukan konfirmasi tersendiri.

## Perbaikan login — 24 November 2026

Login admin diperkuat setelah pengguna melaporkan Edge biasa mengirim form sebagai
GET dengan kredensial di query URL. Form kini dirender server dengan fallback POST,
pesan kegagalan sesi terlihat, dan URL login lama dibersihkan. Pengujian login
development 8/8, startup/restart 2/2, fondasi 10/10, serta produksi 13/13 lulus;
build produksi, TypeScript dan lint lulus (tiga warning gambar bawaan).
Pada 24 November 2026, pengguna mengonfirmasi login pada Edge biasa sudah berhasil
setelah koreksi. Konfirmasi ini mencakup login admin; hasil uji manual fitur harga
Tahap 2A tetap menunggu konfirmasi terpisah.

Koreksi lanjutan: header no-referrer pada patch awal membuat submit native browser
mengirim Origin null dan ditolak Server Actions. Header dokumen login telah
diganti strict-origin; akses resource development mengizinkan alamat IPv4 privat
milik mesin ini secara eksplisit. Uji Edge sungguhan dengan profil sementara,
JavaScript aktif/nonaktif melalui LAN: 3/3 lulus. Uji login 8/8 dan produksi 13/13
juga lulus setelah koreksi. Origin null dan host eksternal tetap ditolak.

Tahap 2A (harga berdasarkan periode dan transparansi rincian tagihan) selesai pada
implementasi dan pengujian otomatis. Tarif periode, perhitungan bersama, snapshot
tagihan dan persetujuan ulang perubahan harga sudah tersedia di web/API/Flutter.
Pemeriksaan metadata read-only pada sesi pemulihan development menemukan migration
Tahap 2A sudah tercatat selesai tanpa rollback; tabel `unit_rates` dan kolom
`reservations.rincian_harga` tersedia. Startup development sudah diperiksa ulang
setelah laporan route 404. Uji manual fitur harga Tahap 2A di web dan HP fisik
belum dikonfirmasi. Panduan tersedia di [TAHAP_2A_HARGA.md](TAHAP_2A_HARGA.md).

## Riwayat penyelesaian fondasi

Tahap penguatan fondasi selesai pada kode dan pengujian otomatis lokal terisolasi.
Pada 3 November 2026, pengguna mengonfirmasi seluruh skenario uji manual yang
dipandu untuk web admin dan Flutter pada HP Android fisik berhasil.
Pemeriksaan metadata PostgreSQL secara read-only pada tanggal yang sama menemukan
migration baseline dan fondasi sudah tercatat selesai pada database aplikasi yang
ditunjuk konfigurasi lokal, tanpa status rollback. Pemeriksaan ini tidak mengubah
data dan tidak mencetak credential. Deployment produksi belum diverifikasi.
Riwayat pekerjaan sempat dijeda pada 29 Oktober dan dilanjutkan sesuai instruksi
pengguna.

## Kondisi awal

- Branch main, commit awal c697ff3; working tree bersih sebelum pengerjaan pertama.
- Tidak ditemukan AGENTS.md aktif atau dokumen rencana/progres sebelum tahap ini.
- Stack dan dependency yang ada digunakan kembali; tidak ada penambahan paket.
- PostgreSQL lokal dapat dihubungi. Semua tes HTTP memakai database sementara
  wisma_pp_test_* yang terpisah dari data aplikasi.
- Baseline HTTP membuktikan login, cek tanggal, pembuatan reservasi dan upload
  pembayaran manual. Kelemahan bukti publik dan reset tanpa verifikasi terbukti.

## Perubahan

1. Reset password dua tahap dengan challenge/kode sekali pakai, hash HMAC, masa
   berlaku 10 menit, maksimal lima percobaan, dan tiga permintaan per email per
   15 menit. Kode baru membatalkan kode lama; reset mencabut JWT lama.
2. Pengiriman development ke outbox filesystem privat tanpa kode pada API/log.
   Produksi menolak sink development dengan 503; pengirim produksi belum dibuat.
3. Bukti baru disimpan di luar public. GET/HEAD hanya untuk admin atau tamu pemilik,
   dengan private/no-store. Proxy, route publik, image optimizer dan contoh Nginx
   membatasi akses. Trace deployment juga mengecualikan environment/bukti privat.
4. Flutter memakai Dio/JWT untuk bytes bukti tanpa cache gambar disk. Data privat
   mengikuti identitas pengguna; perubahan password mengakhiri sesi mobile.
5. Slot dikuasai sejak pembuatan pesanan selama 15 menit. Setelah bukti dikirim,
   Menunggu Konfirmasi memblokir sampai keputusan admin. Selesai berarti disetujui,
   mengikuti kontrak lama. Hold habis/penolakan melepas slot.
6. Alokasi, upload dan keputusan admin memakai transaksi READ COMMITTED serta lock
   unit. Idempotency-Key diserialkan, termasuk untuk payload antarunit; nomor
   reservasi dilindungi advisory lock. Upload gagal dapat dilanjutkan pada ID sama.
7. Checkout adalah batas eksklusif; check-in tamu berikutnya di hari itu diizinkan.
   Parser menolak tanggal kalender invalid. Waktu kedaluwarsa memakai TIMESTAMPTZ;
   koneksi Prisma menetapkan sesi UTC untuk pembacaan waktu yang konsisten.
8. Migration baseline/additive dan skrip pemindahan bukti disiapkan. Skrip
   memverifikasi byte sebelum melepas salinan publik, mendukung retry dan path
   database lama. .env.example ditambahkan tanpa secret.

## Lokasi utama

- admin_web/lib/password-reset.ts dan api/mobile/auth/{forgot-password,reset-password}
- admin_web/lib/private-storage.ts dan route bukti-bayar, src/proxy.ts, next.config.ts
- admin_web/lib/reservation-service.ts, lib/mobile/reservations.ts, lib/prisma.ts
- admin_web/prisma/migrations/ dan scripts/migrate-private-proofs.mjs
- tamu_mobile/lib/features/auth/, features/reservasi/, features/riwayat/
- infra/nginx/wisma-binangkit.conf
- admin_web/tests/ dan tamu_mobile/test/foundation_test.dart

## Hasil pengujian otomatis — 2 November 2026

| Pemeriksaan | Hasil |
|---|---|
| Web ESLint | Lulus; 3 warning img bawaan, 0 error |
| TypeScript | Lulus pemeriksaan terpisah dan build final |
| Prisma validate/generate | Lulus |
| Web production build | Lulus; warning trace awal sudah diperbaiki |
| npm run test:storage | 1/1 lulus |
| npm run test:integration | 10/10 lulus |
| npm run test:production | 4/4 lulus |
| flutter analyze --no-pub | Bersih, tidak ada issue |
| flutter test --no-pub | 4/4 lulus |
| Flutter APK debug final | Berhasil, build/app/outputs/flutter-apk/app-debug.apk |
| git diff --check | Lulus |
| Runtime Nginx | Terhalang: executable tidak tersedia; konfigurasi ditinjau |

Tes HTTP membuktikan alur login, reservasi, upload gagal/pemulihan, akses bukti,
persetujuan/penolakan admin, 20 permintaan alokasi bersamaan, idempotensi antarunit,
checkout bersebelahan, hold kedaluwarsa, preservation migration, serta reset tanpa
kode/expired/replay/brute force dan pencabutan token. Mode produksi membuktikan
bukti baru/lama hanya terbaca pemilik/admin, static PNG dan optimizer tertutup,
sink development ditolak, serta trace tidak membawa data privat.

Kegagalan yang ditemukan lalu diperbaiki selama verifikasi:
- Query advisory lock bertipe void tidak dapat dibaca Prisma; hasil di-cast text.
- Pembacaan waktu adapter pada timezone non-UTC menggeser expiry; sesi koneksi UTC
  ditambahkan dan tes sengaja memakai fixture timezone Jakarta.
- Build awal sandbox mengalami EPERM; build dengan akses yang diperlukan berhasil.
- Build APK awal kehabisan memori pada heap 8 GB; final berhasil dengan heap 2 GB
  dan dua worker melalui GRADLE_OPTS, tanpa mengubah versi dependency.
- Helper tes HEAD mencoba membaca JSON kosong; helper sudah diperbaiki.

## Uji manual development — 3 November 2026

Sumber hasil: pengguna menyatakan sudah mencoba seluruh skenario yang dipandu,
lalu mengonfirmasi semuanya berhasil. Pengujian dilakukan pengguna melalui web
admin dan aplikasi Flutter pada perangkat SM A075F, Android 16 (API 36).
Hasil berikut merupakan konfirmasi pengguna, bukan observasi langsung agen atas
interaksi layar atau pengulangan tes otomatis.

| Skenario | Hasil yang dikonfirmasi pengguna |
|---|---|
| Daftar/login tamu dan katalog | Berhasil |
| Pilih tanggal, jumlah malam, harga, cek ketersediaan dan pembuatan pesanan | Sesuai hasil yang diharapkan; nomor pesanan dan batas pembayaran tampil |
| Upload bukti pembayaran | Status menjadi Menunggu Konfirmasi |
| Buka bukti dan setujui pembayaran pada dasbor admin | Berhasil; status menjadi Selesai |
| Status pesanan pada riwayat mobile | Mengikuti keputusan admin |
| Reservasi pada unit dan malam yang sudah dikuasai | Tidak tersedia |
| Check-in pada tanggal checkout tamu sebelumnya | Diperbolehkan |
| Keluar sebelum upload lalu melanjutkan dari Detail Pesanan | Menggunakan nomor pesanan yang sama |
| Upload gagal ketika web dihentikan, lalu dicoba ulang setelah web aktif | Dapat dipulihkan pada pesanan yang sama tanpa pesanan tambahan |
| Penolakan pembayaran oleh admin | Status Batal dan slot dilepas |
| Pesanan tanpa bukti melewati batas pembayaran 15 menit | Tidak lagi memblokir tanggal |
| URL bukti dibuka melalui incognito tanpa login | Akses ditolak |
| Reset password dengan kode salah, kemudian kode benar dari outbox development | Kode salah ditolak; reset dengan kode benar berhasil; password lama ditolak |

Konfirmasi ini tidak memperluas cakupan menjadi uji Nginx produksi, pengiriman
kode nyata, atau paket rilis. Uji akses bukti antartamu, permintaan bersamaan,
idempotensi API, serta token kedaluwarsa/terpakai tetap didukung hasil pengujian
otomatis yang dicatat di atas.

Verifikasi metadata database oleh agen setelah konfirmasi pengguna:

- `20261028000000_baseline`: selesai, tidak di-rollback.
- `20261028010000_foundation`: selesai, tidak di-rollback.
- Tabel `password_resets` dan kolom `reservations.batas_pembayaran` ditemukan.

## Tahap 2A — harga periode dan rincian tagihan

Persiapan menggunakan kondisi working tree yang sudah berisi perubahan fondasi;
perubahan tersebut dipertahankan. Tidak ditemukan AGENTS.md/AGENTS.override.md
aktif atau rencana pengembangan lain selain dokumentasi progres dan fondasi.
Tidak ada dependency baru, reset database, commit atau deploy produksi pada tahap
ini. Skenario HTTP berjalan pada PostgreSQL sementara, terpisah dari data aplikasi.

Perubahan utama:

1. Manajemen Unit → Tarif Periode menyediakan tambah/edit/hapus aturan per unit,
   periode awal/akhir inklusif, nominal, prioritas dan status aktif. Prioritas
   lebih besar menang; aturan aktif dengan prioritas sama yang bertumpuk ditolak,
   termasuk saat aktivasi draft dan penyimpanan bersamaan. Weekend biasa tetap
   memakai tarif dasar tanpa aturan khusus.
2. `lib/pricing.ts` menghitung setiap malam checkout-eksklusif dari satu query
   aturan periode. Layanan yang sama digunakan simulasi pemilik dan API mobile.
   Aturan tanggal dipusatkan di `lib/reservation-dates.ts`; maksimal 366 malam dan
   total dibatasi INTEGER PostgreSQL.
3. Pembuatan reservasi memeriksa ulang slot dan harga di dalam lock unit yang sama
   dengan alokasi fondasi. Penawaran diikat pada unit/tanggal/tarif memakai HMAC.
   Perubahan tarif menghasilkan 409 dengan rincian baru dan memerlukan persetujuan
   eksplisit tamu; nominal/rincian yang dikirim klien diabaikan. Perubahan harga
   per malam terdeteksi juga ketika total tetap sama.
4. Reservasi baru menyimpan snapshot JSONB tanggal, tarif, subtotal per malam,
   jumlah malam, subtotal dan total. Edit/hapus tarif sesudah pemesanan serta
   retry idempoten tidak menghitung ulang tagihan tersimpan. Reservasi lama
   mempertahankan total asli dan rincian NULL tanpa backfill fiktif.
5. Flutter menampilkan rincian sebelum persetujuan, saat pembayaran, di Detail
   Pesanan dan panel Riwayat. Perubahan harga membutuhkan persetujuan kedua,
   tanpa retry pembuatan otomatis. Label katalog menandai tarif dasar; Detail
   Pesanan tidak memakai harga unit terkini sebagai harga historis.
6. Web menampilkan rincian tersimpan di verifikasi pembayaran dan event kalender.
   Pengaturan tarif dan perubahan tarif dasar menggunakan lock unit yang juga
   dipakai reservasi. Hold 15 menit, pemulihan upload, idempotensi dan perlindungan
   bukti privat dipertahankan.
7. Build/server pengujian dipisahkan ke `.next-pp-test` karena server development
   pengguna masih aktif. `npm run build:test` membangun mode produksi yang sama
   pada direktori tersebut; build aplikasi biasa tetap `npm run build`.

Migration baru: `20261103000000_period_pricing/migration.sql` menambah tabel
`unit_rates` (beserta validasi rentang/nominal/prioritas dan indeks) serta kolom
JSONB nullable `reservations.rincian_harga`. Migration ini diuji pada database
sementara, termasuk preservasi total lama dan rincian NULL. Pemeriksaan metadata
database aplikasi lokal pada penyelesaian implementasi awal masih menemukan
tabel/kolom Tahap 2A belum ada. Pada sesi pemulihan development berikutnya,
migration sudah tercatat selesai dan tabel/kolom tersebut tersedia. Agen tidak
menerapkan migration ke database aplikasi pengguna.

Hasil verifikasi Tahap 2A:

| Pemeriksaan | Hasil |
|---|---|
| Prisma validate/generate | Lulus |
| ESLint | Lulus; 0 error, 3 warning img bawaan |
| TypeScript | Lulus pemeriksaan terpisah dan build produksi |
| npm run test:pricing | 17/17 lulus: tarif normal/khusus/campuran, prioritas, konflik, tanggal invalid, perubahan harga, nominal manipulasi, snapshot historis, migration dan efisiensi query |
| npm run test:integration | 10/10 lulus; termasuk 20 permintaan bersamaan, idempotensi, upload gagal, checkout, reset dan bukti privat |
| npm run test:storage | 1/1 lulus |
| npm run build:test | Build produksi berhasil pada direktori pengujian terpisah |
| npm run test:production | 5/5 lulus; mencakup tarif periode/persetujuan ulang serta otorisasi/static/trace bukti privat |
| flutter analyze --no-pub | Bersih, tidak ada issue |
| flutter test --no-pub | 10/10 lulus; termasuk rincian/legacy dan widget persetujuan ulang dengan idempotency key yang sama |
| APK debug Android | Berhasil; `build/app/outputs/flutter-apk/app-debug.apk`, API `http://127.0.0.1:3000/api` untuk USB reverse |
| git diff --check | Lulus dengan konfigurasi line ending Git proyek |
| UI web/HP fisik Tahap 2A | Belum dijalankan langsung oleh agen atau dikonfirmasi pengguna |

Kendala selama pemeriksaan: validasi Prisma awal memerlukan akses engine; sandbox
menolak spawn proses tes serta akses cache SDK. Pemeriksaan diulang dengan izin
yang diperlukan. Startup tes pertama juga bertabrakan dengan direktori Next.js
development pengguna; pemisahan direktori uji menyelesaikannya. Seluruh suite di
atas kemudian lulus. Warning toolchain Gradle/AGP/Kotlin tetap pekerjaan terpisah.

Panduan migration, kontrak API, kebijakan prioritas dan skenario uji manual web/
Android tersedia di [TAHAP_2A_HARGA.md](TAHAP_2A_HARGA.md). Pembaruan API dan APK
harus terkoordinasi karena pemesanan baru memerlukan token persetujuan penawaran.

## Pemulihan route development — 4 November 2026

Pengguna melaporkan `/login`, `/api/auth/session`, dan API mobile mengembalikan
HTML 404 ketika menjalankan `npm run dev` (Turbopack). Auth.js kemudian gagal
membaca HTML tersebut sebagai JSON. Gejala 404 berhasil direproduksi pada sesi
development yang ada; berkas route tetap tersedia.

Diagnosis pada direktori build baru menunjukkan baik Turbopack maupun Webpack
melayani route dengan benar. Pemeriksaan ulang sesi utama kemudian menemukan
`/login` 200, session/CSRF 200 JSON, katalog 200 JSON, dan `/api/mobile/auth/me`
401 JSON ketika tanpa token. State/cache sesi lama diduga terkait; penyebab
internal Turbopack belum diisolasi secara pasti.

Untuk konsistensi dengan konfigurasi development yang dipakai regresi fondasi,
`dev` dan `dev:lan` kini memakai `--webpack`. Build produksi tetap mengikuti
konfigurasi sebelumnya. Tes baru `npm run test:dev` membaca argumen script `dev`
sebenarnya dan menguji dua boot berurutan dengan cache yang sama, memakai database
sementara. Tes memeriksa halaman login, session/CSRF, penolakan tamu tanpa token,
login tamu dan dasbor admin. Hasil: 2/2 lulus. ESLint lulus dengan tiga warning
gambar bawaan; TypeScript dan `next typegen` lulus.

Cache diagnosis buatan agen dipindahkan ke `.tmp` dan referensi tipe sementara
dibersihkan dari tsconfig. Tidak ada perubahan alur autentikasi, nilai rahasia,
reset database, atau penghentian server pengguna. Pengguna perlu me-restart proses
`npm run dev` yang lama agar argumen Webpack berlaku, lalu memuat ulang browser.

## Perbaikan submit login admin — 24 November 2026

Pengguna mengonfirmasi login berhasil di Chrome normal/incognito dan Edge
InPrivate, tetapi Edge biasa tetap di halaman login. Log menunjukkan submit GET
ke `/login` dengan field kredensial pada query. Nilai kredensial tidak disalin ke
dokumentasi ini. Ini membuktikan alur submit tersebut melewati handler login
JavaScript. Pemicu spesifik pada profil Edge (JavaScript/hydration/ekstensi atau
submit native lainnya) belum diisolasi secara langsung.

Form sebelumnya hanya memiliki onSubmit React tanpa action/method bawaan. Jika
handler tidak mencegat submit, browser memakai GET. Perbaikan yang diterapkan:

- Halaman login menjadi Server Component yang membaca parameter aman dan
  merender form sejak HTML awal. Tampilan/interaksi tetap di `login-view.tsx`.
- Form memiliki Server Action `loginAdmin` sebagai fallback POST sehingga submit
  native tanpa JavaScript tetap menjalankan provider Credentials dan bcrypt.
- Alur JavaScript tetap memakai Auth.js; exception ditangkap, sesi diperiksa,
  kemudian navigasi dokumen baru membaca cookie terbaru.
- Endpoint GET `/login/complete` memeriksa cookie setelah native POST. Cookie
  yang tidak dikirim menghasilkan pesan yang terlihat. Location redirect relatif
  mempertahankan hostname browser, termasuk perbedaan localhost dan IP.
- Callback dibatasi ke halaman admin lokal, mencegah redirect eksternal atau loop
  kembali ke login. Role admin dan validasi password tetap diperiksa backend.
- Query login lama yang mengandung field kredensial dialihkan ke URL bersih;
  halaman login memakai Referrer-Policy strict-origin setelah koreksi LAN di bawah.
  Redirect pembersihan URL lama tetap no-referrer. Log/history yang sudah
  terlanjur menerima URL lama tidak dihapus otomatis. Password yang sempat masuk
  URL/log perlu diganti pengguna setelah berhasil masuk.

File utama: `lib/admin-login.ts`, `auth.ts`, `src/app/login/{page,login-view}.tsx`,
`src/app/login/actions.ts`, `src/app/login/complete/route.ts`, `src/proxy.ts` dan
`next.config.ts`. Tidak ada perubahan skema atau migration baru pada perbaikan ini.

| Pemeriksaan sesi perbaikan login | Hasil |
|---|---|
| npm run test:login | 8/8 lulus: SSR POST, login native, password salah, nonadmin, cookie hilang, callback, origin lain dan URL lama |
| npm run test:dev | 2/2 lulus |
| npm run test:integration | 10/10 lulus, termasuk konkurensi/idempotensi dan bukti privat |
| npm run build:test | Lulus; form login tersedia pada HTML produksi |
| npm run test:production | 13/13 lulus: delapan kasus login dan lima regresi produksi sebelumnya |
| TypeScript | Lulus; pemeriksaan akhir dijalankan setelah server tes selesai agar file tipe generated tidak berubah saat dibaca |
| ESLint | 0 error; tiga warning img bawaan |
| Probe awal server development utama | GET login 200, HTML form memakai POST; policy awal no-referrer kemudian dikoreksi, lihat bagian LAN |
| Edge profil pengguna setelah koreksi lanjutan | Berhasil berdasarkan konfirmasi pengguna pada 24 November 2026 |

Tes memakai database sementara. Tidak ada reset password atau modifikasi akun
admin aplikasi oleh agen. Pengguna perlu me-restart web, membuka URL login bersih
pada tab baru Edge, lalu mencoba lagi. POST native menggunakan `/login`; alur
JavaScript memakai `/api/auth/callback/credentials`. Kredensial tidak boleh masuk
query URL. Pengujian ulang profil Edge tidak memerlukan penghapusan cookie lagi.

## Koreksi Origin null dan akses LAN — 24 November 2026

Pengguna kemudian melaporkan dua error melalui alamat LAN: resource dev/HMR
diblokir untuk hostname IP, serta POST native ditolak karena Origin null tidak
cocok dengan forwarded host. Pemeriksaan menemukan header no-referrer dari patch
awal sebagai penyebab Origin null pada submit form native. Tes HTTP sebelumnya
mengirim Origin secara eksplisit, sehingga tidak menangkap perilaku browser ini.
Kesalahan kebijakan pada patch awal diperbaiki tanpa mengizinkan origin kosong.

- Header dokumen login kini strict-origin: path/query tetap tidak dibagikan lewat
  Referer, dan POST pada origin yang sama mempertahankan Origin yang nyata.
- `allowedDevOrigins` berisi alamat IPv4 privat yang terpasang pada antarmuka
  jaringan mesin server. Daftar dihitung ulang saat Next.js mulai, tanpa wildcard
  jaringan atau penambahan origin null. Opsi ini hanya mengatur resource dev;
  pemeriksaan origin Server Actions tetap aktif.
- Tes penolakan Server Action kini mencakup Origin null dan origin eksternal.
- `tests/edge-login.test.mjs` menjalankan Microsoft Edge headless yang terpasang,
  melalui DevTools Protocol bawaan Node tanpa dependency baru. Profil browser,
  akun, dan PostgreSQL menggunakan fixture sementara, bukan profil/akun pengguna.
  JavaScript dinonaktifkan untuk benar-benar menguji submit HTML native; Origin
  yang dikirim browser dipantau tanpa mencetak payload/password.

Hasil setelah koreksi:

| Pemeriksaan | Hasil |
|---|---|
| Edge nyata tanpa JavaScript melalui IP LAN | Lulus; POST membawa origin LAN dan mencapai dasbor dengan sesi yang benar |
| Edge nyata dengan JavaScript melalui IP LAN | Lulus; autentikasi mencapai halaman unit dan resource dev tidak diblokir |
| Allowlist resource dev | Lulus; host LAN mesin sendiri diterima, host eksternal ditolak |
| npm run test:edge | 3/3 lulus, tidak ada skip pada mesin ini |
| npm run test:login | 8/8 lulus, termasuk penolakan Origin null |
| npm run build:test | Lulus |
| npm run test:production | 13/13 lulus |
| TypeScript dan ESLint | Lulus; tiga warning gambar bawaan |

Tes browser membutuhkan instalasi Microsoft Edge; akan ditandai skip jika tidak
tersedia. Server fixture browser menggunakan port 3108 dan bind LAN, sehingga
suite HTTP dijalankan berurutan. Pengguna perlu restart web lalu membuka tab baru
dengan URL login bersih agar header dokumen lama tidak dipakai lagi. Profil Edge
biasa pengguna setelah koreksi sudah dikonfirmasi berhasil pada 24 November 2026.

## Keterbatasan dan langkah berikutnya

- Migration baseline, fondasi dan harga Tahap 2A lokal sudah tercatat selesai.
  Lanjutkan uji manual fitur harga web/Android menggunakan versi aplikasi terbaru.
  Untuk rollout ke lingkungan
  lain, ikuti FONDASI_PP.md untuk backup, verifikasi baseline, migrate
  resolve/deploy sesuai kondisi target, generate client, pemindahan bukti, dan
  deployment terkoordinasi web/Flutter. Pemindahan setiap berkas bukti lama belum
  diaudit ulang secara independen pada sesi konfirmasi ini.
- Konfigurasi Nginx harus diuji pada server deployment yang sebenarnya.
- Pengiriman kode nyata produksi belum tersedia; jangan mengaktifkan sink
  development di produksi.
- APK yang dibangun adalah debug. Signing rilis masih bawaan. Toolchain Flutter
  memberi warning kompatibilitas Gradle/AGP/Kotlin untuk pembaruan mendatang.
- Tes membersihkan database/proses buatannya pada penutupan normal. Jika turn
  dihentikan paksa, periksa port 3107/3108 dan artefak/database uji tertinggal tanpa
  menghapus data lain.
- Midtrans, RabbitMQ, refund, promo dan fitur lanjutan tetap di luar tahap ini.
