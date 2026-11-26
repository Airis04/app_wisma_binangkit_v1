-- Additive: tidak menghapus atau mengganti data lama.
ALTER TABLE "users" ADD COLUMN "versi_token" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "reservations" ADD COLUMN "batas_pembayaran" TIMESTAMPTZ(3),
  ADD COLUMN "kunci_idempotensi" VARCHAR(80);
-- Pesanan lama yang belum membayar memperoleh masa tenggang.
UPDATE "reservations" SET "batas_pembayaran" = CURRENT_TIMESTAMP + INTERVAL '15 minutes'
WHERE "status_pesanan" = 'Menunggu Pembayaran';
CREATE UNIQUE INDEX "reservations_id_user_kunci_idempotensi_key" ON "reservations"("id_user", "kunci_idempotensi");
CREATE TABLE "password_resets" (
  "id_reset" UUID NOT NULL PRIMARY KEY, "id_user" CHAR(10),
  "email_hash" CHAR(64) NOT NULL, "kode_hash" CHAR(64) NOT NULL,
  "percobaan" INTEGER NOT NULL DEFAULT 0,
  "kedaluwarsa_at" TIMESTAMPTZ(3) NOT NULL, "digunakan_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "password_resets_id_user_fkey" FOREIGN KEY ("id_user") REFERENCES "users"("id_user") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "password_resets_email_hash_created_at_idx" ON "password_resets"("email_hash", "created_at");
