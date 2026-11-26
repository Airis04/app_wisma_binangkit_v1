-- Baseline skema lama. Untuk DB yang sudah berisi tabel, tandai migration ini
-- applied setelah verifikasi skema; jangan jalankan CREATE TABLE pada DB lama.
CREATE SCHEMA IF NOT EXISTS "public";
CREATE TABLE "users" (
  "id_user" CHAR(10) NOT NULL PRIMARY KEY,
  "nama_lengkap" VARCHAR(30) NOT NULL, "email" VARCHAR(30) NOT NULL,
  "password" VARCHAR(100) NOT NULL, "no_telepon" VARCHAR(15) NOT NULL,
  "foto_profil" VARCHAR(255), "role" VARCHAR(10) NOT NULL,
  "created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "units" (
  "id_unit" CHAR(10) NOT NULL PRIMARY KEY, "nama_unit" VARCHAR(30) NOT NULL,
  "kategori" VARCHAR(30) NOT NULL, "harga_per_malam" INTEGER NOT NULL,
  "kapasitas" INTEGER NOT NULL, "fasilitas" TEXT NOT NULL,
  "foto_unit" VARCHAR(255), "status_unit" VARCHAR(20) NOT NULL DEFAULT 'Tersedia'
);
CREATE TABLE "unit_fotos" (
  "id_foto" SERIAL NOT NULL PRIMARY KEY, "id_unit" CHAR(10) NOT NULL,
  "file_path" VARCHAR(255) NOT NULL, "urutan" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "reservations" (
  "id_reservasi" CHAR(10) NOT NULL PRIMARY KEY, "id_user" CHAR(10) NOT NULL,
  "id_unit" CHAR(10) NOT NULL, "tgl_checkin" DATE NOT NULL,
  "tgl_checkout" DATE NOT NULL, "total_tagihan" INTEGER NOT NULL,
  "bukti_bayar" VARCHAR(255), "status_pesanan" VARCHAR(25) NOT NULL,
  "created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "operational_costs" (
  "id_biaya" CHAR(10) NOT NULL PRIMARY KEY, "tanggal_pencatatan" DATE NOT NULL,
  "kategori_pengeluaran" VARCHAR(50) NOT NULL,
  "deskripsi_pengeluaran" VARCHAR(100) NOT NULL, "total_pengeluaran" INTEGER NOT NULL
);
CREATE TABLE "payment_settings" (
  "id_setting" CHAR(10) NOT NULL PRIMARY KEY, "nama_bank" VARCHAR(30) NOT NULL,
  "nomor_rekening" VARCHAR(30) NOT NULL, "nama_pemilik_rekening" VARCHAR(50) NOT NULL,
  "instruksi_pembayaran" VARCHAR(200) NOT NULL, "updated_at" TIMESTAMP NOT NULL
);
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE INDEX "unit_fotos_id_unit_idx" ON "unit_fotos"("id_unit");
CREATE INDEX "reservations_tgl_checkin_tgl_checkout_idx" ON "reservations"("tgl_checkin", "tgl_checkout");
ALTER TABLE "unit_fotos" ADD CONSTRAINT "unit_fotos_id_unit_fkey" FOREIGN KEY ("id_unit") REFERENCES "units"("id_unit") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_id_user_fkey" FOREIGN KEY ("id_user") REFERENCES "users"("id_user") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_id_unit_fkey" FOREIGN KEY ("id_unit") REFERENCES "units"("id_unit") ON DELETE RESTRICT ON UPDATE CASCADE;
