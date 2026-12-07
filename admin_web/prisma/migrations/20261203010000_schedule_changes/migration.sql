CREATE TABLE "schedule_changes" (
  "id" UUID PRIMARY KEY,
  "id_reservasi" CHAR(10) NOT NULL REFERENCES "reservations"("id_reservasi") ON DELETE RESTRICT ON UPDATE CASCADE,
  "request_key" VARCHAR(80) NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK ("status" IN ('PENDING', 'REQUOTE', 'AWAITING_PAYMENT', 'APPLIED', 'REJECTED', 'EXPIRED', 'FAILED')),
  "old_checkin" DATE NOT NULL,
  "old_checkout" DATE NOT NULL,
  "new_checkin" DATE NOT NULL,
  "new_checkout" DATE NOT NULL,
  "old_total" INTEGER NOT NULL CHECK ("old_total" > 0),
  "new_total" INTEGER NOT NULL CHECK ("new_total" > 0),
  "old_price" JSONB,
  "new_price" JSONB NOT NULL,
  "deadline" TIMESTAMPTZ(3),
  "decided_by" CHAR(10) REFERENCES "users"("id_user") ON DELETE RESTRICT ON UPDATE CASCADE,
  "decided_at" TIMESTAMPTZ(3),
  "decision_reason" VARCHAR(500),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "applied_at" TIMESTAMPTZ(3),
  "provider_order_id" VARCHAR(50) UNIQUE,
  "provider_transaction_id" VARCHAR(100) UNIQUE,
  "provider_status" VARCHAR(30),
  "checkout_url" VARCHAR(500),
  "received_at" TIMESTAMPTZ(3),
  "review_reason" VARCHAR(80),
  "lease_owner" UUID,
  "lease_until" TIMESTAMPTZ(3),
  "next_check_at" TIMESTAMPTZ(3),
  CHECK ("new_checkout" > "new_checkin" AND "old_checkout" > "old_checkin"),
  CHECK (("status" = 'APPLIED') = ("applied_at" IS NOT NULL)),
  CHECK (("deadline" IS NULL) = ("provider_order_id" IS NULL)),
  CHECK ("provider_order_id" IS NULL OR "new_total" > "old_total"),
  CHECK ("status" <> 'AWAITING_PAYMENT' OR "deadline" IS NOT NULL),
  CHECK ("received_at" IS NULL OR "provider_transaction_id" IS NOT NULL)
);
CREATE UNIQUE INDEX "schedule_changes_id_reservasi_request_key_key" ON "schedule_changes" ("id_reservasi", "request_key");
CREATE UNIQUE INDEX "schedule_changes_one_active_or_applied" ON "schedule_changes" ("id_reservasi")
  WHERE "status" IN ('PENDING', 'REQUOTE', 'AWAITING_PAYMENT', 'APPLIED');
CREATE INDEX "schedule_changes_id_reservasi_created_at_idx" ON "schedule_changes" ("id_reservasi", "created_at");
CREATE INDEX "schedule_changes_status_deadline_new_checkin_new_checkout_idx" ON "schedule_changes" ("status", "deadline", "new_checkin", "new_checkout");
