CREATE TABLE "cancellation_requests" (
  "id_request" UUID PRIMARY KEY,
  "id_reservasi" CHAR(10) NOT NULL REFERENCES "reservations"("id_reservasi") ON DELETE RESTRICT ON UPDATE CASCADE,
  "request_key" VARCHAR(80) NOT NULL,
  "guest_reason" VARCHAR(500) NOT NULL,
  "status" VARCHAR(12) NOT NULL DEFAULT 'PENDING' CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED')),
  "policy" VARCHAR(40) NOT NULL,
  "checkin_at" TIMESTAMPTZ(3) NOT NULL,
  "window_hours" INTEGER NOT NULL CHECK ("window_hours" > 0),
  "paid_amount" INTEGER NOT NULL CHECK ("paid_amount" > 0),
  "lodging_amount" INTEGER NOT NULL CHECK ("lodging_amount" > 0 AND "lodging_amount" <= "paid_amount"),
  "refund_bps" INTEGER NOT NULL CHECK ("refund_bps" BETWEEN 1 AND 10000),
  "estimated_refund" INTEGER NOT NULL CHECK ("estimated_refund" BETWEEN 1 AND "lodging_amount"),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "decided_at" TIMESTAMPTZ(3),
  "decided_by" CHAR(10) REFERENCES "users"("id_user") ON DELETE RESTRICT ON UPDATE CASCADE,
  "decision_reason" VARCHAR(500),
  CHECK (("status" = 'PENDING' AND "decided_at" IS NULL AND "decided_by" IS NULL AND "decision_reason" IS NULL)
    OR ("status" <> 'PENDING' AND "decided_at" IS NOT NULL AND "decided_by" IS NOT NULL AND "decision_reason" IS NOT NULL))
);
CREATE UNIQUE INDEX "cancellation_requests_id_reservasi_request_key_key" ON "cancellation_requests" ("id_reservasi", "request_key");
CREATE UNIQUE INDEX "cancellation_requests_one_active_per_reservation" ON "cancellation_requests" ("id_reservasi")
  WHERE "status" IN ('PENDING', 'APPROVED');
CREATE INDEX "cancellation_requests_id_reservasi_created_at_idx" ON "cancellation_requests" ("id_reservasi", "created_at");
CREATE INDEX "cancellation_requests_status_created_at_idx" ON "cancellation_requests" ("status", "created_at");

CREATE TABLE "reservation_refunds" (
  "id_refund" UUID PRIMARY KEY,
  "id_request" UUID NOT NULL UNIQUE REFERENCES "cancellation_requests"("id_request") ON DELETE RESTRICT ON UPDATE CASCADE,
  "id_payment" UUID NOT NULL UNIQUE REFERENCES "payment_attempts"("id_payment") ON DELETE RESTRICT ON UPDATE CASCADE,
  "amount" INTEGER NOT NULL CHECK ("amount" > 0),
  "status" VARCHAR(12) NOT NULL DEFAULT 'PROCESSING' CHECK ("status" IN ('PROCESSING', 'FAILED', 'COMPLETED')),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completed_at" TIMESTAMPTZ(3),
  "completed_by" CHAR(10) REFERENCES "users"("id_user") ON DELETE RESTRICT ON UPDATE CASCADE,
  "external_reference" VARCHAR(120) UNIQUE,
  "failed_at" TIMESTAMPTZ(3),
  "failed_by" CHAR(10) REFERENCES "users"("id_user") ON DELETE RESTRICT ON UPDATE CASCADE,
  "failure_reason" VARCHAR(500),
  CHECK (("status" = 'COMPLETED' AND "completed_at" IS NOT NULL AND "completed_by" IS NOT NULL AND "external_reference" IS NOT NULL)
    OR ("status" <> 'COMPLETED' AND "completed_at" IS NULL AND "completed_by" IS NULL AND "external_reference" IS NULL)),
  CHECK ("status" <> 'FAILED' OR ("failed_at" IS NOT NULL AND "failed_by" IS NOT NULL AND "failure_reason" IS NOT NULL))
);
CREATE INDEX "reservation_refunds_status_completed_at_idx" ON "reservation_refunds" ("status", "completed_at");
