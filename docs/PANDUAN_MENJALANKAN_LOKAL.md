# Menjalankan Wisma Binangkit di Windows

Panduan ini memakai proyek `C:\app_wisma_binangkit`, web admin di port `3000`, dan HP Android yang tersambung lewat USB. Web dan HP memakai database PostgreSQL aplikasi lokal serta akun yang sudah terdaftar di sana. Untuk mendaftar sebagai tamu, gunakan email milik Anda yang belum pernah terdaftar.

## Pilih tes yang ingin Anda lakukan

1. **Daftar, login, lihat foto, atau buat reservasi dari HP.** Cukup ikuti langkah **1–3** untuk PostgreSQL, web/API, dan USB. Jika aplikasi dengan URL API yang benar sudah terpasang, buka aplikasinya langsung setelah HP tersambung.
2. **Cek notifikasi atau unduh laporan PDF/Excel.** Lanjut ke langkah **4** untuk menyalakan worker. RabbitMQ membantu mengantarkan pekerjaan. Worker tetap bisa mengambilnya dari PostgreSQL jika RabbitMQ mati.
3. **Buktikan Midtrans mengirim status pembayaran secara otomatis.** Lanjut ke langkah **5** untuk Nginx dan ngrok. Untuk cek checkout atau memakai tombol **Periksa status pembayaran**, backend lokal dapat langsung menghubungi Midtrans Sandbox.

Alur utama berjalan dari **HP → USB (`adb reverse`) → API port 3000 → PostgreSQL**. Saat menguji webhook, jalurnya **Midtrans → ngrok (alamat HTTPS publik) → Nginx port 3110 → endpoint pembayaran di port 3000**.

## Setelah laptop restart

Buka folder `C:\app_wisma_binangkit` di VS Code. Di panel **Terminal**, klik panah di samping tombol **+**, lalu pilih **Git Bash** atau **PowerShell** sesuai tabel. Buat satu tab untuk setiap proses yang perlu tetap berjalan.

| Langkah | Layanan | Gunanya | Terminal |
| --- | --- | --- | --- |
| 1 | PostgreSQL `5432` | Menyimpan akun, reservasi, dan pembayaran. Service Windows biasanya otomatis aktif. | **PowerShell**. Buka sebagai Administrator di luar VS Code jika perlu menyalakan service. |
| 2 | Web admin dan API `3000` | Satu proses menampilkan web admin sekaligus melayani permintaan aplikasi HP. | **Git Bash** |
| 3 | `adb reverse` untuk HP | Meneruskan port `3000` di HP ke port `3000` laptop lewat USB. | **Git Bash** |
| 4 | Worker | Menyelesaikan pekerjaan latar belakang, seperti membuat notifikasi dan file laporan. | **Git Bash** |
| 4 | RabbitMQ `5672` | Broker yang mengantarkan pesan antrean ke worker. | **PowerShell** |
| 5 | Nginx `3110` | Meneruskan hanya rute pembayaran yang diperlukan dan membatasi akses ke layanan lokal lainnya. | **PowerShell** |
| 5 | ngrok | Memberi Nginx alamat HTTPS yang dapat dijangkau Midtrans. | **Git Bash** |

Git Bash dan PowerShell biasa bisa dibuka **di dalam VS Code atau di luar VS Code**. Untuk menjalankannya di luar VS Code, cari **Git Bash** atau **Windows PowerShell** di menu Start. Gunakan jendela di luar VS Code jika ingin proses tetap berjalan saat editor ditutup. Perintah `cd /c/...` digunakan di Git Bash, sedangkan `Set-Location C:\...` dan `$env:...` digunakan di PowerShell.

Port `3109` dipakai oleh sesi Sandbox terpisah dengan database sementara. Panduan ini tetap menggunakan port `3000` untuk data lokal dan akun asli, termasuk ketika metode pembayaran yang diuji memakai Midtrans Sandbox.

### 1. PostgreSQL

Periksa service dari **PowerShell**, baik di VS Code maupun di luar VS Code.

```powershell
Get-Service -Name 'postgresql-x64-18'
```

Jika statusnya `Stopped`, buka **Windows PowerShell** dari menu Start dengan **Run as administrator**, lalu jalankan perintah berikut. Nama service tersebut sesuai dengan pemasangan di laptop ini. Jalankan `Get-Service -Name 'postgresql*'` jika namanya berubah pada instalasi berikutnya.

```powershell
Start-Service -Name 'postgresql-x64-18'
Test-NetConnection 127.0.0.1 -Port 5432 -InformationLevel Quiet
```

Hasil `True` menunjukkan port PostgreSQL dapat dijangkau. Gunakan `admin_web/.env` yang sudah menunjuk ke database lokal Anda agar akun, unit, dan riwayat tetap tersedia.

### 2. Web admin dan API

Di tab **Git Bash — Web**, jalankan perintah berikut. Biarkan terminal tetap terbuka. Jika web sudah merespons di port 3000, gunakan proses yang sedang berjalan.

```bash
cd /c/app_wisma_binangkit/admin_web
npm run dev -- --hostname 127.0.0.1 --port 3000
```

Tunggu `Ready`. Buka `http://127.0.0.1:3000/login` di browser komputer dan masuk dengan akun pemilik. Dari tab **Git Bash** lain, cek bahwa login dan API katalog merespons `200`.

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/login
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/api/mobile/units
```

### 3. HP Android lewat USB

Aktifkan **USB debugging**, sambungkan HP, dan izinkan komputer pada dialog Android. Jalankan perintah berikut di tab **Git Bash — Android**. Ganti `R9RYB01GAKT` jika `adb devices -l` menunjukkan serial yang berbeda.

```bash
adb devices -l
adb -s R9RYB01GAKT reverse tcp:3000 tcp:3000
adb -s R9RYB01GAKT reverse --list
```

HP harus berstatus `device`, dan daftar pemetaan harus memuat `tcp:3000 tcp:3000`. Jika APK debug sudah terpasang dengan URL API `http://127.0.0.1:3000/api`, buka Wisma Binangkit langsung. Masuk dengan akun tamu dan cek **Katalog** serta **Riwayat**.

Untuk menjalankan Flutter dari source dan memperbarui APK debug pada HP, gunakan **Git Bash** setelah dependensi Flutter disiapkan.

```bash
cd /c/app_wisma_binangkit/tamu_mobile
flutter run --no-pub -d R9RYB01GAKT --dart-define=API_BASE_URL=http://127.0.0.1:3000/api
```

Untuk memasang APK debug yang sudah dibangun, gunakan perintah **Git Bash** berikut sebagai alternatif.

```bash
cd /c/app_wisma_binangkit/tamu_mobile
adb -s R9RYB01GAKT install -r build/app/outputs/flutter-apk/app-debug.apk
```

### 4. RabbitMQ dan worker

Periksa dari **PowerShell** apakah broker sudah berjalan.

```powershell
Test-NetConnection 127.0.0.1 -Port 5672 -InformationLevel Quiet
```

Jika hasilnya `False`, gunakan tab **PowerShell — RabbitMQ** untuk menyalakan instalasi portabel Windows yang tersedia di laptop. Biarkan tab terbuka dan tunggu `Server startup complete`.

```powershell
$rabbitRoot = 'C:\app_wisma_binangkit\.tmp\rabbitmq-qa'
$env:ERLANG_HOME = Join-Path $rabbitRoot 'erlang'
$env:RABBITMQ_BASE = Join-Path $rabbitRoot 'instance'
$env:RABBITMQ_CONFIG_FILE = Join-Path $rabbitRoot 'instance\rabbitmq.conf'
$env:RABBITMQ_NODENAME = 'wisma_qa@localhost'
$env:ERL_EPMD_ADDRESS = '127.0.0.1'

& (Join-Path $rabbitRoot 'rabbit\rabbitmq_server-4.4.1\sbin\rabbitmq-server.bat')
```

Di tab **Git Bash — Worker**, jalankan worker untuk database aplikasi. Antrean `wisma.stage2.local` diperuntukkan bagi database ini. Gunakan antrean terpisah jika membuat lingkungan lain.

```bash
cd /c/app_wisma_binangkit/admin_web
RABBITMQ_URL='amqp://127.0.0.1:5672?heartbeat=15' \
  RABBITMQ_STAGE2_QUEUE='wisma.stage2.local' npm run jobs:work
```

`[stage2-worker] RabbitMQ terhubung` berarti worker memakai broker. Jika broker sedang mati, worker beralih ke PostgreSQL dan mencoba menyambung kembali. Untuk memakai PostgreSQL saja, biarkan `RABBITMQ_URL` kosong di `admin_web/.env`, lalu jalankan worker dari tab **Git Bash** baru.

```bash
cd /c/app_wisma_binangkit/admin_web
npm run jobs:work
```

### 5. Nginx dan ngrok untuk webhook Midtrans

Pada langkah ini, jalur publik hanya membuka endpoint notifikasi dan halaman kembali dari pembayaran. Buka login, katalog, dan berkas privat melalui alamat lokal seperti biasa.

#### Siapkan konfigurasi Nginx sekali

Gunakan **PowerShell** jika `C:\nginx\conf\wisma-akun-asli.conf` dan `wisma-akun-asli-upstream.conf` belum ada. Konfigurasi yang sudah dibuat dapat dipakai lagi setelah restart.

```powershell
Set-Location C:\nginx
New-Item -ItemType Directory -Force -Path '.\logs', '.\temp' | Out-Null
$template = Get-Content -Raw -LiteralPath 'C:\app_wisma_binangkit\infra\nginx\midtrans-sandbox-webhook.conf'
$upstream = $template.Replace('127.0.0.1:3109', '127.0.0.1:3000')
$upstream.Replace('Upstream 3109 = npm run sandbox:midtrans dengan database sementara.', 'Upstream 3000 = server lokal akun asli.') |
  Set-Content -LiteralPath '.\conf\wisma-akun-asli-upstream.conf' -Encoding ascii

@'
pid logs/wisma-akun-asli.pid;
events {}
http {
    include C:/nginx/conf/wisma-akun-asli-upstream.conf;
}
'@ | Set-Content -LiteralPath '.\conf\wisma-akun-asli.conf' -Encoding ascii
```

#### Jalankan Nginx saat diperlukan

Di tab **PowerShell — Nginx**, uji konfigurasi. Setelah keluar `test is successful`, nyalakan Nginx dari tab yang sama.

```powershell
Set-Location C:\nginx
.\nginx.exe -t -c conf/wisma-akun-asli.conf
```

```powershell
.\nginx.exe -c conf/wisma-akun-asli.conf
```

Cek penerusan permintaan dari tab **Git Bash**.

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3110/login
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3110/api/payments/midtrans/return
```

Hasil yang diharapkan adalah `404` untuk `/login` dan `200` untuk halaman kembali. Jika halaman kembali menghasilkan `502`, cek server port `3000`. [Panduan Nginx untuk Windows](https://nginx.org/en/docs/windows.html)

#### Buka tunnel dan pasang URL webhook

Di tab **Git Bash — ngrok**, jalankan perintah berikut dan biarkan terminal terbuka.

```bash
ngrok http http://127.0.0.1:3110 --inspect=false
```

1. Salin alamat `https://...` yang muncul pada baris **Forwarding**.
2. Di dashboard **Midtrans Sandbox → Settings → Payment**, isi **Payment Notification URL** dengan `https://DOMAIN-NGROK-ANDA/api/payments/midtrans/notification`. Sesuaikan pengaturan jika alamat Forwarding berubah.
3. Cek bahwa `https://DOMAIN-NGROK-ANDA/login` dan `https://DOMAIN-NGROK-ANDA/api/mobile/units` merespons `404` dengan `curl -i` dari tab **Git Bash** lain. Pastikan alamat Forwarding menunjukkan tujuan `127.0.0.1:3110`.
4. Pertahankan `MIDTRANS_FINISH_URL=http://127.0.0.1:3000/api/payments/midtrans/return` untuk **kembali ke HP melalui USB**. URL ini terpisah dari Payment Notification URL. Snap memakai `callbacks.finish` dari backend pada sesi pembayaran yang baru dibuat.
5. Buat pesanan baru dengan akun tamu, pilih **BCA VA** di Snap Sandbox, lalu selesaikan pembayaran di simulator. Cek **Notification Log** pada transaksi. `settlement` dengan HTTP `200` dan status **Terkonfirmasi** di web membuktikan alur webhook. Periksa sebelum menekan **Periksa status** di HP agar hasil webhook bisa dibedakan dari rekonsiliasi manual.

Pembayaran melalui simulator memakai mode Sandbox, tetapi pesanan dan perubahan status tetap dicatat pada database aplikasi lokal. Gunakan unit dan tanggal yang disisihkan untuk tes. [Pengaturan pembayaran Midtrans](https://docs.midtrans.com/docs/payment-settings) · [Panduan simulator Midtrans](https://docs.midtrans.com/docs/testing-payment-on-sandbox)

## Persiapan satu kali atau instalasi ulang

Untuk pemasangan saat ini, bagian **Setelah laptop restart** sudah cukup. Gunakan bagian ini saat dependensi, program, atau konfigurasi perlu disiapkan kembali.

- **Web dan database.** Versi yang dipakai pada laptop ini adalah Node.js 24 dan PostgreSQL 18. Dari **Git Bash** di `admin_web`, jalankan `npm ci` saat pertama menyiapkan checkout atau setelah lockfile berubah. Jika `admin_web/.env` hilang, buat dari [.env.example](../admin_web/.env.example). Isi `DATABASE_URL` ke PostgreSQL lokal dan pulihkan nilai autentikasi dari salinan privat Anda. Pertahankan rahasia autentikasi dan kunci enkripsi refund yang sudah dipakai pada database tersebut.
- **Migrasi.** Dari **Git Bash** di `admin_web`, jalankan `npx prisma migrate status`. Untuk perubahan skema, buat cadangan, pastikan `DATABASE_URL` menunjuk ke database yang benar, lalu jalankan `npx prisma migrate deploy` serta `npx prisma generate`. Pada pertukaran laptop, pulihkan cadangan PostgreSQL dan folder unggahan dari instalasi lama agar akun serta foto tetap ada. Gunakan `npm run seed:admin` hanya jika menyiapkan admin pertama di database baru dan sudah mengisi variabel `SEED_ADMIN_*` secara privat. Pendaftaran tamu dilakukan dari HP. [Panduan migrasi Tahap 2](TAHAP_2_PENYELESAIAN.md#migration)
- **Flutter.** Siapkan Flutter dan Android SDK Platform Tools. Di **Git Bash**, cek `flutter doctor`, lalu jalankan `flutter pub get` dari `tamu_mobile`. Flutter 3.44.4 dipakai saat panduan ini diperiksa. Untuk membuat APK debug dari folder yang sama, jalankan `flutter build apk --debug --no-pub --dart-define=API_BASE_URL=http://127.0.0.1:3000/api`.
- **RabbitMQ portabel.** Jika folder `.tmp\rabbitmq-qa` sudah dibersihkan, unduh arsip Windows x64 Erlang/OTP 27.3.4.20 dan RabbitMQ Windows 4.4.1. Ekstrak sehingga `erlang\bin\erl.exe` dan `rabbit\rabbitmq_server-4.4.1\sbin\rabbitmq-server.bat` tersedia di bawah `.tmp\rabbitmq-qa`. Buat `instance\rabbitmq.conf` di folder tersebut dengan isi di bawah. Bila memakai Docker, tersedia konfigurasi Compose dan panduan tersendiri. [Erlang/OTP untuk Windows](https://github.com/erlang/otp/releases/tag/OTP-27.3.4.20) · [RabbitMQ 4.4.1](https://github.com/rabbitmq/rabbitmq-server/releases/tag/v4.4.1) · [Panduan Compose proyek](TAHAP_2_PENYELESAIAN.md#jalankan-broker-lokal)
- **Nginx dan ngrok.** Jika Nginx hilang, ekstrak versi Windows sehingga `C:\nginx\nginx.exe` tersedia. Instal ngrok Windows. Di **Git Bash**, cek `ngrok version`, lalu daftarkan authtoken dari akun Anda sekali lewat `ngrok config add-authtoken`. Simpan token dan kredensial di konfigurasi lokal. [Instalasi Nginx Windows](https://nginx.org/en/docs/windows.html) · [Setup ngrok](https://ngrok.com/docs/start)
- **Midtrans.** Pada konfigurasi backend lokal `admin_web/.env` atau `.env.development.local`, gunakan `MIDTRANS_ENABLED=true`, `MIDTRANS_ENVIRONMENT=sandbox`, serta Server Key dan Signature Secret Key dari dashboard **Sandbox**. Gunakan Finish URL port `3000` dari langkah sebelumnya. Restart web setelah pengaturan backend berubah. [Panduan konfigurasi Midtrans proyek](TAHAP_2B_PEMBAYARAN.md)

Isi `.tmp\rabbitmq-qa\instance\rabbitmq.conf` untuk RabbitMQ portabel.

```ini
listeners.tcp.default = 127.0.0.1:5672
distribution.listener.interface = 127.0.0.1
```

Saat memindahkan atau mencadangkan instalasi, sertakan foto unit dan profil di `admin_web/public/uploads/`, serta penyimpanan privat sesuai `PRIVATE_STORAGE_DIR` atau `admin_web/private/`. Simpan cadangan dan berkas environment di tempat privat di luar Git.

## Jika ada masalah

| Gejala | Cek dulu |
| --- | --- |
| HP `unauthorized` atau `offline` | Buka kunci HP, sambungkan ulang kabel, izinkan USB debugging, lalu cek `adb devices -l`. |
| HP gagal tersambung atau menampilkan data sesi lain | Cek web `3000`, `adb reverse --list`, serta `API_BASE_URL` yang dipakai APK. Untuk akun dan riwayat lokal, gunakan `3000 → 3000`. |
| Katalog mengembalikan `500` atau log Prisma `P2022` | Periksa `DATABASE_URL` dan jalankan `npx prisma migrate status` dari **Git Bash** di `admin_web`. Terapkan migrasi setelah backup dan verifikasi target database. |
| Ekspor tetap antre atau notifikasi belum muncul | Cek log worker. `RabbitMQ terhubung` atau `Outbox PostgreSQL aktif` menunjukkan jalur pemrosesan yang sedang dipakai. |
| Nginx gagal menyala | Di **PowerShell** dari `C:\nginx`, jalankan `.\nginx.exe -t -c conf/wisma-akun-asli.conf`, lalu cek `logs\error.log` dan port `3110`. |
| Webhook mendapat `502` atau timeout | Cek server `3000`, Nginx `3110`, tunnel ngrok, dan alamat terbaru pada dashboard Midtrans Sandbox. |
| Browser HP gagal membuka halaman kembali | Cek pemetaan `3000 → 3000`, Finish URL, dan respons halaman `/api/payments/midtrans/return`. Gunakan pesanan baru jika sesi Snap lama masih menyimpan Finish URL sebelumnya. |

Setelah selesai menguji webhook, hentikan ngrok dengan `Ctrl+C` di tab **Git Bash**, lalu hentikan Nginx dari **PowerShell** dengan perintah berikut. Hentikan Flutter, web, worker, dan RabbitMQ dari terminal masing-masing jika sudah tidak digunakan. PostgreSQL dapat tetap berjalan sebagai service Windows.

```powershell
Set-Location C:\nginx
.\nginx.exe -s quit -c conf/wisma-akun-asli.conf
```

Untuk rincian alur yang perlu diuji setelah semua layanan siap, buka [checklist pengujian Tahap 2](TAHAP_2_PENYELESAIAN.md#skenario-yang-harus-dicatat).
