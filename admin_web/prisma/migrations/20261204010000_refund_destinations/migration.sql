CREATE TABLE "cancellation_refund_destinations" (
  "id_request" UUID PRIMARY KEY,
  "encrypted_destination" TEXT NOT NULL,
  "account_last4" CHAR(4) NOT NULL CHECK ("account_last4" ~ '^[0-9]{4}$'),
  CONSTRAINT "cancellation_refund_destinations_id_request_fkey"
    FOREIGN KEY ("id_request") REFERENCES "cancellation_requests" ("id_request")
    ON DELETE RESTRICT ON UPDATE CASCADE
);
