# Kembali dari Midtrans Sandbox — 27 November 2026

## Penyebab dan bukti

Payload create Snap sebelumnya tidak mengirim `callbacks.finish`. Snap memakai
Finish URL pengaturan/dashboard; pada kejadian HP yang dilaporkan, tujuan tersebut
adalah example.com. Route `/api/payments/midtrans/return` sebenarnya sudah tersedia,
tetapi belum dihubungkan ke payload. Nilai dashboard tidak diubah lewat otomatisasi.

Pemeriksaan akun sintetis pada backend pengguna menemukan pembayaran Rp200.000
berstatus PAID dan reservasi Selesai (makna kontrak lama: terkonfirmasi), tanpa
needs_review. Status ini diperoleh dari backend/reconciliation, bukan disimpulkan
dari screenshot. Tanpa ID pada screenshot, tidak mengklaim setiap gambar pasti
mewakili record yang sama.

Setelah menekan OK di Snap, pilih **Buka aplikasi Wisma Binangkit**. Halaman
kembali memakai Android Intent yang ditujukan ke paket aplikasi. APK terbaru
menerima tautan tersebut dan membuka aplikasi melalui peluncur Android. Jika
detail pesanan masih terbuka, aplikasi memperbarui status saat kembali aktif.
Jika Android sudah menutup aplikasi, buka pesanan dari Riwayat setelah aplikasi
dimulai kembali. **Aplikasi terbaru** tetap tersedia sebagai jalur manual.

Jika APK yang terpasang belum mengenali tautan, browser yang mendukung fallback
Android Intent kembali ke petunjuk di halaman Finish URL. Untuk memeriksa tombol
tanpa membuat pembayaran, buka Finish URL langsung di browser HP setelah memasang
APK terbaru. Pada 2 Desember 2026, uji intent langsung pada HP berhasil membuka
aplikasi setelah pembaruan. Pada 3 Desember 2026, pengguna mengonfirmasi tombol
**Buka aplikasi Wisma Binangkit** berhasil membuka pesanan yang sama setelah
checkout Sandbox di HP. Status **Pembayaran berhasil** tampil dan tombol bayar
hilang. Hasil webhook dan pemeriksaan web admin dicatat di
[PROGRES_PP.md](PROGRES_PP.md).

## Konfigurasi Finish URL

Untuk server sandbox lokal di port 3109, isi **Finish URL** pada dashboard Sandbox
→ Settings → Snap Preference → System Settings → Redirection URL:

```text
http://127.0.0.1:3109/api/payments/midtrans/return
```

Nilai yang sama disimpan lokal pada `admin_web/.env.sandbox.local`:

```dotenv
MIDTRANS_FINISH_URL=http://127.0.0.1:3109/api/payments/midtrans/return
```

Nilai ini nonrahasia. Credential tetap di backend dan tidak diubah dalam perbaikan
ini. `createSnap` mengirim `callbacks.finish` agar transaksi baru memakai route
tersebut. API mengesampingkan Finish URL dashboard sesuai kontrak Snap. Samakan
dashboard untuk fallback/konsistensi. Checkout/token lama tidak diregenerasi hanya
untuk mengganti tujuan; pesanan lunas tetap dibuka melalui Riwayat/detail aplikasi.

Jika variabel kosong, backend membentuk path return dari origin **AUTH_URL** yang
sudah dikonfigurasi, bukan Host/header/query pengguna. Sesi sandbox yang sedang
berjalan memiliki AUTH_URL port 3109, sehingga fallback memakai alamat yang sama.
Jika MIDTRANS_FINISH_URL diisi tetapi tidak valid, tidak diam-diam memakai fallback.
Create baru dinonaktifkan; rekonsiliasi/signature transaksi yang sudah ada tetap
memerlukan credential, bukan Finish URL.

URL harus path return yang diimplementasikan, maksimum 255 karakter, tanpa
credential/query/fragment. HTTPS didukung untuk host publik; HTTP hanya untuk
loopback/IP privat development. Placeholder example.com ditolak. Konfigurasi ini
tidak menyisipkan ID reservasi, token, atau URL Snap ke Finish URL.

## Koneksi HP

APK development mengakses API pada 127.0.0.1:3000. Browser Finish URL memakai port
3109. Keduanya memerlukan reverse tersendiri saat memakai USB:

```bash
cd /c/app_wisma_binangkit/tamu_mobile
adb devices
adb -s SERIAL_HP reverse tcp:3000 tcp:3109
adb -s SERIAL_HP reverse tcp:3109 tcp:3109
adb -s SERIAL_HP install -r build/app/outputs/flutter-apk/app-debug.apk
```

Gunakan ID HP yang benar. Mapping hilang ketika koneksi USB/ADB terputus dan perlu
diperiksa ulang. URL loopback di atas bukan alamat untuk tamu tanpa koneksi USB.
Untuk pengujian melalui internet, gunakan domain HTTPS publik menuju ingress
terbatas yang sudah disiapkan, dan set MIDTRANS_FINISH_URL serta dashboard ke
alamat publik + path return. Domain HTTPS publik belum disiapkan pada putaran ini.

**Finish URL berbeda dari webhook**:

| Tujuan | Route | Fungsi |
|---|---|---|
| Browser tamu | GET `/api/payments/midtrans/return` | Tombol buka aplikasi dan petunjuk kembali manual |
| Server Midtrans | POST `/api/payments/midtrans/notification` | Signature + GET Status kanonik + layanan settlement |

adb reverse tidak membuat webhook dapat dijangkau internet. URL webhook publik
tetap diperlukan untuk pengujian notifikasi nyata. Rekonsiliasi detail/tombol
status dapat membaca GET Status tanpa bergantung pada kedatangan webhook.

## Perilaku dan keamanan

- Tombol **Buka aplikasi Wisma Binangkit** membuka APK yang mendaftarkan tautan
  `wismabinangkit://payment/return`. Tujuan tombol tetap. Informasi dan status
  pesanan diperoleh lewat API aplikasi.
- Parameter Midtrans seperti order_id/status_code/transaction_status diabaikan.
  HTML sama meskipun parameter diubah; tidak ada akses DB pada handler return.
  CSP, no-referrer dan no-store membatasi penyebaran parameter ke sumber lain.
- Resume aplikasi memakai ReservationRefreshScope/polling bersama untuk membaca
  detail **ID yang sama**. Tidak menambah timer, route navigasi, create pembayaran,
  atau hold baru. Status PENDING mendapat teks Menunggu verifikasi pembayaran dan
  petunjuk/tombol Periksa status pembayaran.
- PAID dari backend menghilangkan tindakan bayar ulang. PAID yang perlu review
  tetap mendapat prioritas label pemeriksaan. Snapshot, idempotensi, ledger sekali,
  expiry dan jalur manual/bukti privat tidak diubah.

## Hasil pemeriksaan aktual

| Pemeriksaan | Hasil |
|---|---|
| Pembayaran backend dengan DB/provider tiruan | 33/33 lulus; payload callback, URL tidak sah, return palsu/berulang, otorisasi, konkurensi, webhook terlambat dan ledger |
| Flutter analyze / seluruh tes Flutter | Bersih / 67/67 lulus, termasuk resume PENDING → PAID pada ID/deadline sama tanpa membuka checkout lagi |
| Build web / tes build produksi | Berhasil / 13/13 lulus |
| Lint / TypeScript | 0 error (3 warning foto img lama) / lulus |
| APK debug | Berhasil, API http://127.0.0.1:3000/api |
| Sandbox nyata BCA | Satu pesanan sintetis Rp200.000 di DB terpisah, checkout terbuka dan simulator menampilkan Payment successful |
| Kembali dari layar sukses nyata di Edge | Tombol desktop berlabel Return to merchant’s page (padanan OK) ditekan lewat event browser; tujuan adalah handler return yang diimplementasikan, bukan example.com |
| HP | Awalnya terdeteksi, lalu terputus sebelum browser return dapat dibuka. Uji langsung OK/Recent Apps/resume APK terbaru di HP belum dilakukan |

Driver browser awal mencari label OK secara literal, sehingga belum menekan tombol
desktop yang labelnya berbeda. Selector driver diperbaiki dan **sesi sandbox lunas
yang sama** dibuka ulang; tidak membuat pembayaran tambahan untuk pengujian klik.
Replay memakai handler GET aktual di server loopback terisolasi port 3112; route
Next.js yang sama juga diuji melalui suite HTTP. Lingkungan/DB milik tes dibersihkan;
server port 3109 dan data pengguna tidak dihentikan/reset.

Tidak mengklaim webhook internet atau keseluruhan alur launcher Android sudah
diuji dari hasil desktop. Tidak ada dependency/migration baru. Screenshot halaman
kembali tersimpan lokal pada `.tmp/return-real-finish.png`; URL Snap/token/VA tidak
dicetak. Detail progres ada di [PROGRES_PP.md](PROGRES_PP.md).

## Uji ulang HP

1. Pertahankan sesi sandbox yang masih berjalan. Pastikan kedua adb reverse aktif,
   lalu buka URL Finish di Chrome HP terlebih dahulu: petunjuk harus tampil.
2. Untuk pesanan yang sudah lunas, buka Riwayat/detail. Status terkonfirmasi dan
   tidak ada ajakan membayar ulang. Jangan mengulang pembayaran pesanan tersebut.
3. Untuk menguji callback baru, buat reservasi sintetis terpisah sekali. Catat ID,
   tenggat dan total; selesaikan VA melalui simulator sandbox.
4. Tekan OK atau Return to merchant lalu ketuk **Buka aplikasi Wisma Binangkit**.
   Setujui dialog jika browser memintanya. Detail yang masih terbuka akan
   diperbarui. Jika status masih menunggu, beri jeda 15 detik lalu pilih
   **Periksa status pembayaran**. Jika tombol tidak membuka aplikasi, gunakan
   **Aplikasi terbaru** untuk kembali.
5. Ulangi Back manual dari browser dan background/resume; identitas serta tenggat
   tidak berubah. Webhook terlambat tidak boleh membuat aplikasi mengandalkan
   parameter browser. Ulangi membuka halaman return; pemasukan tidak bertambah.
6. Jika konfigurasi host diubah, restart terencana diperlukan untuk environment
   proses. Ingat Ctrl+C pada sandbox-session membersihkan DB sintetis sesi itu;
   jangan menghentikannya hanya untuk membuka ulang pesanan.

Referensi resmi: [Snap Preference](https://docs.midtrans.com/docs/snap-preference-snap-checkout-settings),
[Custom Finish URL](https://docs.midtrans.com/docs/snap-advanced-feature),
[Callbacks Object](https://docs.midtrans.com/reference/json-objects), dan
[Simulator sandbox](https://docs.midtrans.com/docs/testing-payment-on-sandbox).

Cara Chrome membuka aplikasi dari tombol dijelaskan di
[Android Intents with Chrome](https://developer.chrome.com/docs/android/intents).
