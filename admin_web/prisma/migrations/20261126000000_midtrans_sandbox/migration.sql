CREATE TABLE "payment_attempts" (
  "id_payment" UUID PRIMARY KEY,
  "id_reservasi" CHAR(10) NOT NULL UNIQUE REFERENCES "reservations"("id_reservasi") ON DELETE RESTRICT ON UPDATE CASCADE,
  "channel" VARCHAR(10) NOT NULL CHECK (channel IN ('MANUAL','MIDTRANS')),
  "status" VARCHAR(20) NOT NULL CHECK (status IN ('PREPARING','READY','PENDING','UNKNOWN','PAID','FAILED','EXPIRED','MANUAL_REVIEW')),
  "expected_amount" INTEGER NOT NULL CHECK (expected_amount > 0),
  "currency" CHAR(3) NOT NULL DEFAULT 'IDR' CHECK (currency = 'IDR'),
  "provider_order_id" VARCHAR(50) UNIQUE,
  "provider_transaction_id" VARCHAR(100) UNIQUE,
  "payment_method" VARCHAR(50), "provider_status" VARCHAR(30),
  "snap_token" VARCHAR(100), "checkout_url" VARCHAR(500),
  "expires_at" TIMESTAMPTZ(3), "paid_at" TIMESTAMPTZ(3),
  "received_at" TIMESTAMPTZ(3), "confirmed_at" TIMESTAMPTZ(3),
  "needs_review" BOOLEAN NOT NULL DEFAULT false, "review_reason" VARCHAR(80),
  "legacy" BOOLEAN NOT NULL DEFAULT false,
  "lease_owner" UUID, "lease_until" TIMESTAMPTZ(3), "next_check_at" TIMESTAMPTZ(3),
  "last_checked_at" TIMESTAMPTZ(3), "last_error_code" VARCHAR(50),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ((channel = 'MANUAL' AND provider_order_id IS NULL) OR
         (channel = 'MIDTRANS' AND provider_order_id IS NOT NULL AND expires_at IS NOT NULL))
);
CREATE INDEX "payment_attempts_needs_review_created_at_idx" ON "payment_attempts"(needs_review, created_at);
CREATE INDEX "payment_attempts_channel_status_next_check_at_idx" ON "payment_attempts"(channel, status, next_check_at);

-- Total historis dipertahankan. Waktu pembayaran/konfirmasi lama TIDAK direka.
INSERT INTO payment_attempts(id_payment,id_reservasi,channel,status,expected_amount,payment_method,legacy,created_at,updated_at)
SELECT md5('wisma-legacy-payment:' || id_reservasi)::uuid, id_reservasi, 'MANUAL',
  CASE WHEN status_pesanan = 'Selesai' THEN 'PAID'
       WHEN status_pesanan = 'Menunggu Konfirmasi' THEN 'MANUAL_REVIEW' ELSE 'FAILED' END,
  total_tagihan, 'transfer_manual', true, created_at AT TIME ZONE 'UTC', CURRENT_TIMESTAMP
FROM reservations WHERE (status_pesanan IN ('Selesai','Menunggu Konfirmasi') OR bukti_bayar IS NOT NULL)
  AND total_tagihan > 0;
