-- Additive: total reservasi lama dipertahankan, rincian lama tetap NULL.
ALTER TABLE "reservations" ADD COLUMN "rincian_harga" JSONB;

CREATE TABLE "unit_rates" (
  "id_tarif" UUID NOT NULL PRIMARY KEY,
  "id_unit" CHAR(10) NOT NULL,
  "nama_tarif" VARCHAR(60) NOT NULL,
  "tgl_mulai" DATE NOT NULL,
  "tgl_selesai" DATE NOT NULL,
  "harga_per_malam" INTEGER NOT NULL,
  "prioritas" INTEGER NOT NULL DEFAULT 100,
  "aktif" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "unit_rates_dates_check" CHECK ("tgl_selesai" >= "tgl_mulai"),
  CONSTRAINT "unit_rates_price_check" CHECK ("harga_per_malam" > 0),
  CONSTRAINT "unit_rates_priority_check" CHECK ("prioritas" BETWEEN 1 AND 1000),
  CONSTRAINT "unit_rates_id_unit_fkey" FOREIGN KEY ("id_unit") REFERENCES "units"("id_unit") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "unit_rates_id_unit_aktif_tgl_mulai_tgl_selesai_idx"
  ON "unit_rates"("id_unit", "aktif", "tgl_mulai", "tgl_selesai");
