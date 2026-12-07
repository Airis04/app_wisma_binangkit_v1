-- Attribusi berlaku untuk event baru. Worker lama tetap dapat membaca payload.
CREATE FUNCTION stage2_actor_notice(reservation_id TEXT, guest_id TEXT, guest_title TEXT, admin_title TEXT, admin_path TEXT, sender_id TEXT)
RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  IF guest_id IS NULL AND reservation_id IS NOT NULL THEN
    SELECT id_user::TEXT INTO guest_id FROM reservations WHERE id_reservasi = reservation_id;
  END IF;
  INSERT INTO outbox_jobs(kind, payload) VALUES ('NOTICE', jsonb_build_object(
    'reservation', reservation_id, 'guest', guest_id, 'guestTitle', guest_title,
    'adminTitle', admin_title, 'adminPath', admin_path, 'senderId', sender_id));
END;
$$;

CREATE OR REPLACE FUNCTION stage2_cancellation_event() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE title TEXT; actor TEXT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  END IF;
  title := CASE NEW.status WHEN 'PENDING' THEN 'Pengajuan pembatalan diterima'
    WHEN 'APPROVED' THEN 'Pembatalan disetujui' ELSE 'Pembatalan ditolak' END;
  IF NEW.status = 'PENDING' THEN
    SELECT id_user INTO actor FROM reservations WHERE id_reservasi = NEW.id_reservasi;
  ELSE
    actor := NEW.decided_by;
  END IF;
  PERFORM stage2_actor_notice(NEW.id_reservasi, NULL, title, title, '/pembayaran/pembatalan', actor);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION stage2_refund_event() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE title TEXT; reservation TEXT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  END IF;
  SELECT id_reservasi INTO reservation FROM cancellation_requests WHERE id_request = NEW.id_request;
  title := CASE NEW.status WHEN 'PROCESSING' THEN 'Refund sedang diproses'
    WHEN 'FAILED' THEN 'Refund perlu ditindaklanjuti' ELSE 'Pengembalian dana selesai' END;
  PERFORM stage2_actor_notice(reservation, NULL, title, title, '/pembayaran/pembatalan', CASE NEW.status WHEN 'FAILED' THEN NEW.failed_by WHEN 'COMPLETED' THEN NEW.completed_by ELSE NULL END);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION stage2_schedule_event() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE title TEXT; actor CHAR(10); state TEXT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.status IS NOT DISTINCT FROM OLD.status AND NEW.review_reason IS NOT DISTINCT FROM OLD.review_reason
       AND NEW.credit_completed_at IS NOT DISTINCT FROM OLD.credit_completed_at THEN RETURN NEW; END IF;
  END IF;
  state := NEW.status;
  IF NEW.status = 'PENDING' THEN
    SELECT id_user INTO actor FROM reservations WHERE id_reservasi = NEW.id_reservasi;
  ELSIF NEW.credit_completed_at IS NOT NULL THEN
    actor := NEW.credit_by;
    state := 'CREDIT_COMPLETED';
  ELSIF NEW.status IN ('REQUOTE','AWAITING_PAYMENT','REJECTED','APPLIED') AND NEW.review_reason IS NULL THEN
    actor := NEW.decided_by;
  END IF;
  INSERT INTO schedule_decision_events(schedule_id,status,actor_id,reason,total,price)
    VALUES (NEW.id,state,actor,CASE WHEN NEW.status <> 'PENDING' THEN COALESCE(NEW.review_reason, NEW.decision_reason) ELSE NULL END,
      NEW.new_total,NEW.new_price);
  title := CASE WHEN NEW.review_reason IS NOT NULL THEN 'Pembayaran selisih perlu diperiksa'
    WHEN NEW.credit_completed_at IS NOT NULL THEN 'Pengembalian selisih selesai'
    WHEN NEW.status = 'PENDING' THEN 'Pengajuan perubahan jadwal diterima'
    WHEN NEW.status = 'REQUOTE' THEN 'Konfirmasi penawaran tarif terbaru'
    WHEN NEW.status = 'AWAITING_PAYMENT' THEN 'Tagihan selisih perubahan jadwal tersedia'
    WHEN NEW.status = 'APPLIED' THEN 'Jadwal reservasi diperbarui'
    WHEN NEW.status = 'EXPIRED' THEN 'Tenggat perubahan jadwal habis'
    WHEN NEW.status = 'FAILED' THEN 'Pembayaran selisih gagal'
    ELSE 'Perubahan jadwal ditolak' END;
  PERFORM stage2_actor_notice(NEW.id_reservasi, NULL, title, title, '/pemesanan/perubahan-jadwal', CASE WHEN state = 'CREDIT_COMPLETED' OR NEW.status IN ('PENDING','REJECTED','REQUOTE') THEN actor ELSE NULL END);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION stage2_message_event() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE reservation TEXT;
BEGIN
  SELECT id_reservasi INTO reservation FROM complaint_tickets WHERE id = NEW.ticket_id;
  IF NEW.from_admin THEN
    PERFORM stage2_actor_notice(reservation, NULL, 'Pengelola membalas aduan Anda', NULL, '/aduan?id=' || NEW.ticket_id, NEW.sender_id);
  ELSE
    PERFORM stage2_actor_notice(reservation, NULL, 'Pesan aduan Anda terkirim', 'Pesan aduan dari tamu', '/aduan?id=' || NEW.ticket_id, NEW.sender_id);
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION stage2_reservation_activity() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.source = 'APP' AND NEW.status_pesanan = 'Menunggu Pembayaran' THEN
    PERFORM stage2_actor_notice(NEW.id_reservasi, NEW.id_user, 'Anda membuat reservasi', NULL, '/pemesanan', NEW.id_user);
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER stage2_reservation_created AFTER INSERT ON reservations
  FOR EACH ROW EXECUTE FUNCTION stage2_reservation_activity();
