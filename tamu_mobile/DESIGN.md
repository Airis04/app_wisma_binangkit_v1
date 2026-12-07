---
name: Wisma Binangkit Android
description: Tema Material 3 untuk aplikasi tamu
colors:
  primary: "#1E3A8A"
  primary-container: "#DCE8FF"
  on-primary-container: "#17346F"
  surface: "#F5F8FD"
  surface-white: "#FFFFFF"
  surface-low: "#EEF4FD"
  surface-container: "#E8EFF9"
  surface-high: "#E1EAF7"
  surface-highest: "#D8E4F3"
  on-surface: "#132238"
  on-surface-variant: "#46566D"
  outline: "#63748D"
  outline-variant: "#D6E0EE"
  success-container: "#E1F2E8"
  on-success-container: "#195035"
  attention-container: "#FFF0CE"
  on-attention-container: "#65440A"
  error: "#B42318"
typography:
  body:
    fontFamily: Roboto
    fontSize: "14px"
    fontWeight: 400
  title:
    fontFamily: Roboto
    fontSize: "22px"
    fontWeight: 700
rounded:
  sm: "8px"
  md: "12px"
  lg: "16px"
spacing:
  page: "16px"
  section: "18px"
components:
  primary-button:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface-white}"
    rounded: "{rounded.md}"
    padding: "12px 16px"
  card:
    backgroundColor: "{colors.surface-white}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.lg}"
---

## Overview

Biru navy menandai tindakan utama dan pilihan aktif. Permukaan putih dan abu
kebiruan menyatukan katalog, formulir, dan navigasi. Tema Flutter didefinisikan
di [theme.dart](lib/config/theme.dart).

## Colors

Gunakan `surface` untuk latar dan `surface-white` untuk kartu serta input.
Gunakan `surface-low` untuk latar kartu profil dan `surface-container` untuk
bilah navigasi. Hijau dan amber menyampaikan status dengan ikon dan label,
misalnya “Terkonfirmasi” dan “Menunggu Pembayaran”.

## Typography

Gunakan peran teks Material 3. Judul dan nama profil memakai bobot tebal.
Berikan ruang untuk nama, alamat email, dan label menu agar dapat melipat
ketika ukuran teks meningkat.

## Layout

Pengaturan menampilkan identitas akun, Aktivitas, Keamanan, lalu tindakan
keluar. Editor profil dan kata sandi menempati layar tersendiri. Daftar dan
formulir dapat digulir dengan area sentuh tombol minimal 48 dp.

## Elevation & Depth

Kartu menggunakan garis tepi tipis dan tanpa bayangan. Warna permukaan memberi
pemisahan tambahan pada profil dan bilah navigasi.

## Components

Gunakan `FilledButton` untuk menyimpan formulir, `TextButton` untuk tindakan
ringan, serta `ListTile` untuk membuka layar berikutnya. Penanda status
menggunakan [StatusLabel](lib/shared/widgets/status_label.dart).
