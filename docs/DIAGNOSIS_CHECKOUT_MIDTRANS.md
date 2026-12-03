# Diagnosis pembukaan Snap — 27 November 2026

## Pembaruan setelah credential diganti

Probe sekarang menerima Core **HTTP 200 + JSON status_code 404** sebagai order
diagnostik yang belum ada. Checker lama hanya menerima HTTP 404, sehingga salah
melabeli respons ini UNEXPECTED_RESPONSE. Snap HTTP 400 pada probe tanpa order/
nominal tetap merupakan validasi yang diharapkan. Empat tes unit klasifikasi
lulus dan `npm run sandbox:check` nyata exit 0. Respons 200 saja tanpa status
yang sesuai, 401/403, 5xx, atau transaksi yang benar-benar ada tetap tidak dianggap
hasil probe yang diharapkan.

Dengan credential terbaru, backend/DB sintetis terpisah di port 3112 berhasil
membuat Snap nyata, menyimpan token/URL, dan mengirim URL kepada pemilik lewat
API 200. Snapshot Rp400.000, ID dan tenggat tetap; status sebelum metode dipilih
dan lanjut pembayaran tidak mengganti URL/payment ID. Halaman checkout nyata
berhasil dimuat di Edge headless pada 420×900: TEST, nominal, timer dan tiga VA
terlihat. Tidak ada metode dipilih atau pembayaran/settlement/webhook yang diuji.
Server/database pemeriksaan 3112 dibersihkan. Uji launcher Android masih terpisah.

Bagian 401 di bawah adalah bukti historis sebelum penggantian credential;
credential sekarang sudah diterima pada probe dan pembuatan checkout nyata.

## Bukti awal pada lingkungan pengguna, sebelum credential diperbarui

Browser belum terbuka. Pesan lama `Pembayaran belum dapat dibuka. Periksa status
pesanan yang sama.` berasal dari adapter backend `createSnap`, bukan launcher.
Pemeriksaan hanya membaca konfigurasi sebagai metadata, tanpa mencetak nilainya.

| Tahap | Bukti |
|---|---|
| Android → backend | Dua intent MIDTRANS tersedia pada DB sesi sandbox pengguna; login akun sintetis melalui server port 3109 berhasil HTTP 200 |
| Penyimpanan intent | Keduanya UNKNOWN, token dan checkout URL belum tersimpan; nominal berasal dari reservasi |
| Snap Sandbox | Probe dengan credential lokal, tanpa order_id/nominal/data pelanggan, ditolak **HTTP 401**, tanpa token/redirect URL |
| GET Status Sandbox langsung | Ditolak HTTP 401 |
| Backend aktif → GET Status | Endpoint status akun pemilik memberi HTTP aplikasi 503, `STATUS_AUTH_REJECTED`, stage `status_read`, HTTP provider 401, serta correlation ID |
| Pengiriman URL ke Flutter | Tidak tersedia pada intent tersebut; tidak ada URL yang dapat diteruskan ke launcher |
| Launcher | Kode hanya memanggil launcher bila menerima URL. Belum ada bukti bahwa konfigurasi Android/browser menyebabkan kegagalan awal ini |

Konfigurasi lokal: fitur true, environment sandbox, kedua key terisi, tidak ada
placeholder/spasi luar, Merchant ID kosong (opsional). Credential yang saat ini
dipakai **ditolak oleh otorisasi Sandbox**. Belum dapat dipastikan dari file lokal
apakah nilai adalah Key Name, key salah/expired/revoked, atau milik environment/
akun berbeda. Bentuk prefix saja tidak dipakai untuk memutuskan validitas key.
Izin produk belum dapat dibuktikan ketika otorisasi masih 401.

HTTP asli dari percobaan pertama di HP tidak disimpan kode lama; error provider
diratakan menjadi `SNAP_RESPONSE_UNKNOWN`/`PROVIDER_UNAVAILABLE`. Probe saat
diagnosis dan panggilan backend aktif di atas merupakan bukti aktual kondisi kini.
Tidak ada transaksi baru yang dibuat untuk probe otorisasi. Hold lama yang telah
habis tidak diperpanjang atau dihidupkan kembali.

Pengaturan webhook tidak menjadi penyebab yang terbukti untuk kegagalan membuka
checkout: pembuatan Snap dan penerimaan URL terjadi sebelum browser/webhook.
Signature Secret Key tetap khusus verifikasi signature; tidak dicoba sebagai
pengganti Server Key untuk melewati 401.

## Perbaikan backend

- `lib/midtrans.ts` mempertahankan HTTP provider, termasuk response non-JSON,
  membedakan auth 401, permission 403, validasi create 400/422, timeout, jaringan,
  respons 201 tidak sah dan hasil ambigu/duplikat/5xx. Error provider tidak
  diteruskan sebagai 401 sesi login tamu; API aplikasi memakai 503 dengan code.
- Penolakan create yang pasti pada persiapan baru dicatat sebagai PREPARING dengan
  kode penolakan dan DTO `status_checkout=CREATE_REJECTED`. Intent/order ID tetap
  dapat dilanjutkan setelah konfigurasi diperbaiki. Ini bukan kegagalan pembayaran
  yang mengizinkan pembuatan tagihan kedua atau perpindahan jalur.
- Bila percobaan sebelumnya ambigu, error pemeriksaan berikutnya tidak dianggap
  bukti bahwa transaksi sebelumnya tidak pernah tercipta. UNKNOWN dipertahankan.
  Sebaliknya, polling yang gagal tidak menghapus pengetahuan tentang penolakan
  create yang sudah pasti; kode penolakan tersimpan tetap tersedia untuk pemulihan.
- HTTP 201 memerlukan token nonkosong dan URL HTTPS checkout sandbox yang sah.
  Setelah disimpan, URL hanya dikirim ke pemilik pesanan yang layak dibayar.
- GET Status 404 sebelum metode dipilih mempertahankan URL/status Snap valid.
  Membuka kembali URL tidak meregenerasi token atau mengubah expiry. Pemulihan
  melalui GET Status dan create order ID sama hanya untuk intent tanpa URL, dengan
  lease, backoff dan batas waktu asli yang masih memenuhi kebijakan.
- Payload tetap memakai total snapshot, order ID unik stabil, tiga VA yang sudah
  dipilih, serta expiry 15 menit tertambat ke tenggat awal. Tidak mengirim item_details
  atau nominal Android. Tidak mengubah skema/constraint/aturan hold.

Diagnostik menggunakan UUID correlation ID serta stage `api_received`,
`intent_prepared`, `snap_create_request/response`, `checkout_persisted`,
`checkout_failed`, `api_response`, dan `status_read_request/response`.
API error berisi code, trace_id, stage dan HTTP provider jika tersedia. Respons
sukses menyertakan `X-Payment-Trace-Id`. Log hanya metadata terpilih; tidak mencetak
credential, Authorization/JWT, body provider, Snap token atau URL checkout lengkap.

## Perbaikan Android

`payment_actions.dart` memisahkan hasil API dari hasil launcher. Sesi yang valid
dapat dibuka langsung lewat URL tersimpan. Jika launcher mengembalikan false atau
melempar exception, tampilkan **Coba buka lagi** pada sesi yang sama; exception
platform tidak dicetak karena dapat membawa URL privat.

`Lanjutkan pembayaran` tetap tersedia pada intent otomatis yang masih layak
dilanjutkan, termasuk setelah error API. Pilihan jalur lain tidak ditawarkan saat
hasil belum pasti. Backend menjaga lease/idempotensi saat persiapan diulang.
Jika URL telah tersedia setelah respons terputus, lanjut membuka URL tersebut
tanpa POST create/pemeriksaan status tambahan. Resume tetap memakai polling bersama.

`ApiException` mempertahankan code dan trace ID dari backend. Parser pembayaran
menerima `status_checkout`/`kode_gangguan` tambahan. Log Flutter hanya stage,
correlation ID terverifikasi format UUID dan hasil launcher, tanpa URL/token.
Tidak ada perubahan manifest, dependency atau mekanisme WebView: bukti awal
menunjuk penolakan sebelum launcher, dan checkout tetap browser eksternal.

## Probe konfigurasi

Dari Git Bash di `admin_web`:

```bash
npm run sandbox:check
```

Script membaca `.env.sandbox.local`, hanya menuju host Sandbox resmi, memakai
timeout 8 detik dan tidak menulis DB. Probe Core membaca order diagnostik yang
tidak ada (diharapkan HTTP 404 atau HTTP 200 dengan JSON status_code 404). Probe Snap mengirim `transaction_details` kosong tanpa
order/nominal (diharapkan 400 validasi). Keduanya tidak menciptakan reservasi atau
checkout. Hasil 401 adalah penolakan otorisasi; 403 penolakan izin. Hasil 404/400
tersebut belum membuktikan transaksi checkout lengkap.

Hasil nyata saat diagnosis awal: **Core 401 dan Snap 401**, exit code 1. Ini merupakan
kegagalan konfigurasi yang saat itu masih terbuka, bukan suite tiruan yang gagal.

Periksa dashboard **Sandbox → Settings → Access Keys → Payment**:

1. Gunakan **nilai rahasia Server Key**, bukan Key Name/Client Key/Merchant ID.
   Key baru hanya ditampilkan saat Generate; jika nilainya tidak tersimpan,
   buat key sandbox baru dengan izin Snap Checkout Write dan Core API Read.
2. Gunakan key aktif, belum expired, dari merchant/environment yang sama.
   Signature Secret Key diisi terpisah pada variabel khususnya. Jangan mengubah
   merchant di tengah intent yang masih ambigu.
3. Simpan lokal dan jalankan probe lagi; jangan kirim key ke chat/log/Git.
4. Proses backend membaca environment saat dimulai. Setelah konfigurasi berubah,
   perlu reload/restart terencana. **Ctrl+C pada sandbox-session membersihkan DB
   sintetis sesi tersebut** sesuai kontrak script. Dokumentasikan hasil sebelum
   menutupnya; jangan memakai `migrate reset` atau menghapus data aplikasi.
5. Pada sesi baru gunakan reservasi sintetis baru. Di dalam sesi yang masih sama,
   retry harus tetap memakai ID/intent/tenggat lama dan tidak boleh membuka hold
   yang sudah kedaluwarsa.

Sumber resmi diperiksa: [Access Keys](https://docs.midtrans.com/docs/access-keys),
[Snap Advanced Feature](https://docs.midtrans.com/docs/snap-advanced-feature),
dan [url_launcher](https://pub.dev/packages/url_launcher).

## Pengujian dan uji HP

Regresi launcher gagal → Coba buka lagi dibuktikan **gagal sebelum patch UI**.
Provider tiruan menguji keberhasilan 201, 401/403/validasi, respons hilang/persist
gagal, 5xx/duplikat, 201 URL tidak sah, 404 dengan sesi valid, retry stabil,
otorisasi, konkurensi, pembayaran terlambat dan pencatatan dana sekali.
Widget test membuktikan retry launcher tanpa create, exception launcher tanpa
URL bocor, respons terputus dengan URL tersimpan, serta regresi P1/P2/router.
Hasil aktual lengkap ada pada [PROGRES_PP.md](PROGRES_PP.md).

Hasil sesi ini: pembayaran 32/32, fondasi 10/10, harga 17/17, build produksi 13/13,
Flutter 66/66; analyze bersih, build web/APK berhasil, TypeScript/Prisma valid,
lint 0 error dengan tiga warning foto `<img>` yang sudah ada. Hasil tersebut memakai
provider tiruan/DB sementara. Pada putaran diagnosis awal probe nyata masih 401;
hasil setelah penggantian key dijelaskan pada pembaruan di atas. Checkout HP belum
terverifikasi. Tidak ada dependency atau migration baru.

Untuk mempertahankan server pengguna, tes memakai cache `.tmp/next-checkout-tests`
dan tsconfig sementara terpisah. Test support dan build script menerima override
direktori; tsconfig aplikasi tidak diubah. Contoh Git Bash:

```bash
WISMA_TEST_DIST_DIR=.tmp/next-checkout-tests npm run test:payments
```

Setelah credential diterima dan server/APK terbaru siap:

1. Login akun sintetis di HP, konfirmasi sekali, catat ID/tenggat/total.
2. Buka Kelola pembayaran → Bayar sekarang. Snap sandbox harus benar-benar
   terbuka di browser. Catat hasil ini terpisah dari keberhasilan build/probe.
3. Back tanpa memilih metode; 404 Core tidak boleh menghilangkan sesi. Lanjutkan
   harus membuka checkout yang sama tanpa menambah intent/hold.
4. Coba tutup/buka aplikasi, putuskan koneksi lalu pulihkan. Jika browser gagal,
   Coba buka lagi harus tetap tersedia pada sesi yang sah.
5. Biarkan satu pesanan uji habis tenggat: tidak boleh dibayar sebagai hold baru.
   Manual/upload tetap diuji pada pesanan jalur manual terpisah.
6. Pembayaran/simulator/webhook mengikuti [Tahap 2B](TAHAP_2B_PEMBAYARAN.md).
   Redirect/launcher sukses tidak membuktikan lunas. adb reverse menghubungkan HP
   ke backend lokal; webhook membutuhkan HTTPS publik tersendiri.

APK: `tamu_mobile/build/app/outputs/flutter-apk/app-debug.apk`, API development
`http://127.0.0.1:3000/api`. Checkout nyata sudah dibuktikan di Edge setelah key
diperbarui; launcher dan browser Android masih perlu uji pada sesi backend terbaru.
Tidak dinyatakan selesai hanya berdasarkan tes tiruan atau APK berhasil dibangun.
