# Perbaikan duplikasi Page key Android — 27 November 2026

## Kondisi dan bukti

Flutter aktual: **3.44.4**, Dart **3.12.2**; `pubspec.yaml` meminta
`go_router ^14.6.2`, lockfile serta package config memakai **14.8.1**.
Tidak ditemukan AGENTS.md/AGENTS.override.md pada root atau subfolder proyek
dalam pencarian yang mengecualikan dependency, build, cache dan artefak tes.
Perubahan Tahap 2B dan konfigurasi lokal pengguna dipertahankan.

Tidak ditemukan custom `pageBuilder`, `MaterialPage`, `CustomTransitionPage`,
`NoTransitionPage`, key berbasis ID reservasi, atau `StatefulShellRoute` pada
router aplikasi. Router memakai satu `ShellRoute` dengan Navigator internal;
Page dibangun oleh adapter go_router yang meneruskan `state.pageKey`.

Tes yang menggunakan `WismaBinangkitApp` dan `appRouterProvider` asli membuktikan
urutan berikut memicu assertion yang sama dengan laporan HP:

1. Katalog, lalu push detail unit.
2. Pilih Pesan; formulir berada di root Navigator.
3. Pilih tanggal, ambil penawaran, konfirmasi sekali dengan repository tiruan.
4. Tekan ikon Lihat detail pesanan; callback `openReservation` melakukan
   `push('/riwayat/:id')` menuju route yang sebelumnya berada dalam shell.

Daftar match pada **root Navigator** sebelum perbaikan:

```text
ShellRouteMatch       key K-shell     → katalog (Navigator dalam shell)
ImperativeRouteMatch  key K-unit      → detail unit
ImperativeRouteMatch  key K-pesan     → formulir reservasi
ShellRouteMatch       key K-shell     → detail pesanan (shell kedua)
```

`K-shell` muncul dua kali pada Navigator yang sama. Nilai sebenarnya di tes
berasal dari identitas/hash ShellRoute, bukan ID reservasi. go_router 14.8.1
menggabungkan push dengan shell yang sama hanya jika match teratas kompatibel;
di sini halaman root menyela shell sehingga shell kedua ditambahkan dengan key
yang sama. Menambahkan `state.pageKey` pada custom Page tidak menyelesaikan
duplikasi identitas shell ini.

Stack trace lengkap reproduksi lokal ada pada artefak privat/ignored
`.tmp/navigation-before.log`, dengan frame utama:

```text
NavigatorState._debugCheckDuplicatedPageKeys  navigator.dart:4068
NavigatorState._updatePages
NavigatorState.didUpdateWidget
HeroControllerScope                        go_router/src/builder.dart:436
_tap                                       reservation_flow_test.dart
```

Logcat yang tersedia saat pemeriksaan tidak memuat stack lama dari kejadian HP.
Urutan tindakan pengguna pada kejadian awal belum dikonfirmasi; reproduksi di atas
merupakan penyebab yang terbukti pada konfigurasi aplikasi, bukan asumsi tentang
semua kemungkinan pemicu di perangkat.

Referensi primer: [ShellRoute](https://pub.dev/documentation/go_router/14.8.1/go_router/ShellRoute-class.html),
[aturan push dan shell](https://github.com/flutter/packages/blob/main/packages/go_router/doc/navigation.md),
serta [laporan upstream perpindahan keluar/masuk shell](https://github.com/flutter/flutter/issues/156585).
Kesimpulan utama didasarkan pada reproduksi lokal dan source dependency terpasang,
bukan hanya kemiripan laporan upstream.

## Perubahan

`tamu_mobile/lib/config/router.dart`:

- Route `/riwayat/:idReservasi` dipindahkan dari shell ke root Navigator, mengikuti
  pola halaman detail unit/formulir yang sudah ada. Shell tetap menaungi katalog,
  Riwayat dan Pengaturan. Detail pesanan tampil penuh dengan Back; navigasi tab
  tersedia kembali setelah Back. URL dan parameter ID tetap sama.
- Push tetap dipakai untuk membuka detail. Back mengembalikan formulir/daftar
  sebelumnya dengan state yang sama. Tidak ada penggantian seluruh push menjadi go.
- Perubahan autentikasi sebelumnya juga membuat ulang GoRouter melalui `ref.watch`.
  Tes kedua membuktikan instance router berganti saat state profil berubah.
  Router kini dibuat sekali per ProviderContainer, redirect membaca auth terbaru,
  dan listenable memperbarui redirect. Router/listenable dibersihkan saat provider
  dibuang. Logout/login tetap mengubah akses, tanpa mempertahankan halaman privat.
- Page tetap menggunakan key bawaan go_router, unik per push dan stabil saat
  rebuild/refresh. Tidak menambah UniqueKey, menonaktifkan assertion, mengubah SDK,
  atau meng-upgrade dependency.

Root Navigator sesudah perbaikan memuat satu shell, detail unit, formulir, lalu
detail pesanan dengan key push tersendiri. Push sah ke ID yang sama tetap dapat
mempunyai Page berbeda; tes memeriksa keunikan key dan perilaku pop-nya.

Tidak ada perubahan backend, database, skema, credential, atau transaksi provider.
Navigasi hanya membuka ID yang sudah ada. Hold/tenggat backend, snapshot, pemulihan
upload, bukti privat, jalur manual/Midtrans dan polling bersama dipertahankan.

## Pengujian dan batas verifikasi

Tes ditambahkan pada `tamu_mobile/test/reservation_flow_test.dart`, memakai router
asli dan repository/launcher sintetis. Tes lama tetap berjalan pada harness masing-
masing; cakupan shell yang sebelumnya hilang kini diuji secara khusus.

- Reproduksi assertion dan pergantian instance router **gagal sebelum perbaikan**.
- Katalog → detail unit → konfirmasi → detail pesanan → Back ke State formulir sama.
- Tombol Kelola pembayaran sesudah konfirmasi otomatis membuka ID/snapshot/tenggat
  yang sama, tanpa membuat checkout atau reservasi kedua.
- Buka/Back/buka ulang dari katalog serta Riwayat setelah berpindah tab.
- Callback dua kali dan push ID sama: key berbeda, tanpa assertion, pop kembali
  ke asal. Tidak mengklaim seluruh callback ganda otomatis digabung menjadi satu.
- Refresh/poll/resume setelah launcher checkout tiruan: Page key/State tetap,
  browser tidak dibuka ulang dan ID/tenggat/snapshot tidak diubah.
- Update profil, logout/login, dan pembangunan ulang aplikasi dengan data API
  sintetis; tidak mengklaim pemulihan seluruh stack setelah Android mematikan proses.

Hasil pemeriksaan lengkap dan pemeriksaan HP dicatat pada
[PROGRES_PP.md](PROGRES_PP.md). APK terbaru berada di
`tamu_mobile/build/app/outputs/flutter-apk/app-debug.apk`, dengan API development
`http://127.0.0.1:3000/api`.

Hasil aktual: analyze bersih, seluruh **62/62** tes Flutter lulus (54 regresi lama
dan 8 kasus router baru), APK debug berhasil. Dua tes utama gagal sebelum patch
router dan lulus sesudahnya. Satu tes pilihan pembayaran memerlukan scroll ke
komponen ListView di luar viewport; ini diperbaiki pada tes, tanpa mengubah UI.
Build masih memberi peringatan toolchain Gradle/AGP/Kotlin/KGP yang sudah ada.

HP terdeteksi ADB, tetapi pemasangan/pemeriksaan APK pada perangkat belum dilakukan
karena perangkat sedang dipakai dan waktu uji menunggu konfirmasi pengguna.
Pengujian navigasi/resume pada putaran ini adalah widget test; launcher browser
tiruan tidak menggantikan Back/resume browser Android nyata.

## Uji ulang di HP

1. Pertahankan server sandbox pengguna di port 3109. Pasang APK sebagai pembaruan,
   tanpa menghapus data aplikasi. Untuk satu HP terhubung, dari `tamu_mobile`:

   ```bash
   adb devices
   adb reverse tcp:3000 tcp:3109
   adb install -r build/app/outputs/flutter-apk/app-debug.apk
   ```

2. Login memakai akun sintetis sesi sandbox bila diperlukan. Pilih unit/tanggal
   kosong → cek tagihan → konfirmasi **sekali** → catat ID/tenggat → Kelola
   pembayaran atau ikon detail. Detail harus terbuka tanpa layar assertion.
3. Back harus mengembalikan tahap pembayaran formulir yang sama. Buka detail lagi;
   nomor pesanan/tenggat/snapshot harus tetap. Tidak perlu konfirmasi kedua.
4. Kembali ke katalog, buka pengingat pesanan; Back, pindah Riwayat/Pengaturan/
   Riwayat, lalu buka ID sama. Coba ketukan cepat dan Back berulang.
5. Pada pembayaran uji yang masih sah, buka Snap, Back ke aplikasi, lalu lakukan
   background/resume. Status mengikuti backend, bukan callback browser. Jangan
   membayar ulang pesanan lunas/review. Uji transfer manual/upload pada pesanan
   sintetis jalur manual yang terpisah.
6. Buka/tutup rincian harga dan periksa tanggal checkout; ulangi dengan teks besar.
   Jika masih muncul assertion, catat urutan tombol, waktu, dan stack Flutter;
   jangan sertakan credential, URL Snap privat atau payload pembayaran.

`adb reverse` hanya menghubungkan HP ke backend lokal. Prosedur webhook/VA sandbox
nyata tetap mengikuti [Tahap 2B](TAHAP_2B_PEMBAYARAN.md) dan belum dibuktikan oleh
tes routing/launcher tiruan ini.
