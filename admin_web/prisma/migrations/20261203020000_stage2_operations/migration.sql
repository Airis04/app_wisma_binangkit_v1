ALTER TABLE reservations
  ADD COLUMN source VARCHAR(12) NOT NULL DEFAULT 'APP' CHECK (source IN ('APP','EXTERNAL')),
  ADD COLUMN operational_note VARCHAR(500),
  ADD COLUMN checkin_actual TIMESTAMPTZ(3),
  ADD COLUMN checkout_actual TIMESTAMPTZ(3),
  ADD COLUMN checkin_by CHAR(10) REFERENCES users(id_user) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD COLUMN checkout_by CHAR(10) REFERENCES users(id_user) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT reservation_stay_audit CHECK (
    (checkin_actual IS NULL) = (checkin_by IS NULL) AND
    (checkout_actual IS NULL) = (checkout_by IS NULL) AND
    (checkout_actual IS NULL OR (checkin_actual IS NOT NULL AND checkout_actual >= checkin_actual))
  );
CREATE INDEX reservations_id_user_checkout_actual_idx ON reservations(id_user, checkout_actual);
CREATE INDEX reservations_id_unit_tgl_checkin_tgl_checkout_idx ON reservations(id_unit,tgl_checkin,tgl_checkout);
-- The previous cross-column estimate CHECK was named by PostgreSQL.
ALTER TABLE cancellation_requests DROP CONSTRAINT cancellation_requests_refund_bps_check,
  DROP CONSTRAINT cancellation_requests_check1,
  ADD CONSTRAINT cancellation_requests_refund_bps_check CHECK (refund_bps BETWEEN 0 AND 10000),
  ADD CONSTRAINT cancellation_requests_estimated_refund_check CHECK (estimated_refund BETWEEN 0 AND lodging_amount);

ALTER TABLE schedule_changes
  ADD COLUMN credit_amount INTEGER,
  ADD COLUMN credit_completed_at TIMESTAMPTZ(3),
  ADD COLUMN credit_reference VARCHAR(120) UNIQUE,
  ADD COLUMN credit_by CHAR(10) REFERENCES users(id_user) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT schedule_credit_audit CHECK (
    (credit_amount IS NULL OR (status = 'APPLIED' AND credit_amount = old_total - new_total AND credit_amount > 0)) AND
    (credit_completed_at IS NULL) = (credit_reference IS NULL) AND
    (credit_completed_at IS NULL) = (credit_by IS NULL) AND
    (credit_completed_at IS NULL OR credit_amount IS NOT NULL)
  );
DROP INDEX schedule_changes_one_active_or_applied;
CREATE UNIQUE INDEX schedule_changes_one_active ON schedule_changes(id_reservasi)
  WHERE status IN ('PENDING','REQUOTE','AWAITING_PAYMENT');
CREATE TABLE schedule_decision_events (
  id BIGSERIAL PRIMARY KEY, schedule_id UUID NOT NULL REFERENCES schedule_changes(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  status VARCHAR(24) NOT NULL, actor_id CHAR(10), reason VARCHAR(500),
  total INTEGER NOT NULL, price JSONB NOT NULL, created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX schedule_decision_events_schedule_id_id_idx ON schedule_decision_events(schedule_id,id);

CREATE TABLE policy_revisions (
  id SERIAL PRIMARY KEY, kind VARCHAR(16) NOT NULL CHECK (kind IN ('CANCELLATION','SCHEDULE','LOYALTY')),
  settings JSONB NOT NULL, admin_id CHAR(10) NOT NULL, reason VARCHAR(500) NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX policy_revisions_kind_id_idx ON policy_revisions(kind,id);
CREATE TABLE unit_blocks (
  id UUID PRIMARY KEY, id_unit CHAR(10) NOT NULL REFERENCES units(id_unit) ON DELETE RESTRICT ON UPDATE CASCADE,
  starts_on DATE NOT NULL, ends_on DATE NOT NULL CHECK (ends_on > starts_on), reason VARCHAR(500) NOT NULL,
  created_by CHAR(10) NOT NULL, created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  released_by CHAR(10), released_at TIMESTAMPTZ(3), CHECK ((released_by IS NULL) = (released_at IS NULL))
);
CREATE INDEX unit_blocks_id_unit_starts_on_ends_on_idx ON unit_blocks(id_unit,starts_on,ends_on);
CREATE TABLE loyalty_coupons (
  id UUID PRIMARY KEY, id_user CHAR(10) NOT NULL, reward_index INTEGER NOT NULL CHECK (reward_index > 0),
  percent INTEGER NOT NULL CHECK (percent IN (5,10,15,20)), expires_at TIMESTAMPTZ(3) NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reserved_by CHAR(10) UNIQUE REFERENCES reservations(id_reservasi) ON DELETE RESTRICT ON UPDATE CASCADE,
  UNIQUE (id_user,reward_index)
);
CREATE INDEX loyalty_coupons_id_user_expires_at_idx ON loyalty_coupons(id_user,expires_at);
CREATE TABLE complaint_tickets (
  id UUID PRIMARY KEY, id_reservasi CHAR(10) NOT NULL UNIQUE REFERENCES reservations(id_reservasi) ON DELETE RESTRICT ON UPDATE CASCADE,
  subject VARCHAR(100) NOT NULL, status VARCHAR(12) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_PROGRESS','RESOLVED')),
  resolution VARCHAR(500), resolved_by CHAR(10), resolved_at TIMESTAMPTZ(3),
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (status <> 'RESOLVED' OR (resolution IS NOT NULL AND resolved_by IS NOT NULL AND resolved_at IS NOT NULL))
);
CREATE INDEX complaint_tickets_status_updated_at_idx ON complaint_tickets(status,updated_at);
CREATE TABLE complaint_messages (
  id UUID PRIMARY KEY, ticket_id UUID NOT NULL REFERENCES complaint_tickets(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  request_key VARCHAR(80) NOT NULL, sender_id CHAR(10) NOT NULL, from_admin BOOLEAN NOT NULL,
  body VARCHAR(2000) NOT NULL, created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (ticket_id,sender_id,request_key)
);
CREATE INDEX complaint_messages_ticket_id_created_at_idx ON complaint_messages(ticket_id,created_at);
CREATE TABLE complaint_attachments (
  message_id UUID PRIMARY KEY REFERENCES complaint_messages(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  image BYTEA NOT NULL CHECK (octet_length(image) BETWEEN 1 AND 2097152)
);
CREATE TABLE outbox_jobs (
  id BIGSERIAL PRIMARY KEY, kind VARCHAR(16) NOT NULL CHECK (kind IN ('NOTICE','PUSH','REPORT')), payload JSONB NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, available_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  attempts INTEGER NOT NULL DEFAULT 0, lease UUID, lease_until TIMESTAMPTZ(3), done_at TIMESTAMPTZ(3), failed_at TIMESTAMPTZ(3),
  published_until TIMESTAMPTZ(3)
);
CREATE INDEX outbox_jobs_done_at_failed_at_available_at_id_idx ON outbox_jobs(done_at,failed_at,available_at,id);
CREATE TABLE user_notices (
  id BIGSERIAL PRIMARY KEY, job_id BIGINT NOT NULL, recipient_id CHAR(10) NOT NULL,
  title VARCHAR(120) NOT NULL, reservation_id CHAR(10), admin_path VARCHAR(120),
  read_at TIMESTAMPTZ(3), created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (job_id,recipient_id)
);
CREATE INDEX user_notices_recipient_id_id_idx ON user_notices(recipient_id,id);
CREATE TABLE report_exports (
  id UUID PRIMARY KEY, admin_id CHAR(10) NOT NULL, format VARCHAR(4) NOT NULL CHECK (format IN ('PDF','XLSX')),
  filter JSONB NOT NULL, status VARCHAR(10) NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED','READY','FAILED')),
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, completed_at TIMESTAMPTZ(3), content BYTEA,
  CHECK ((status = 'READY') = (content IS NOT NULL))
);
CREATE INDEX report_exports_admin_id_created_at_idx ON report_exports(admin_id,created_at);
