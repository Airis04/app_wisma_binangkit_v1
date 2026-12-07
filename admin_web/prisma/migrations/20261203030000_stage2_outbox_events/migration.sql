-- Pencatatan event mengikuti commit sumber. Retry perubahan dengan status sama
-- tidak membuat event baru. Worker tidak memiliki akses ke payload pembayaran.
CREATE FUNCTION stage2_notice(reservation_id TEXT, guest_id TEXT, guest_title TEXT, admin_title TEXT, admin_path TEXT)
RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  IF guest_id IS NULL AND reservation_id IS NOT NULL THEN
    SELECT id_user::TEXT INTO guest_id FROM reservations WHERE id_reservasi = reservation_id;
  END IF;
  INSERT INTO outbox_jobs(kind, payload) VALUES ('NOTICE', jsonb_build_object(
    'reservation', reservation_id, 'guest', guest_id, 'guestTitle', guest_title,
    'adminTitle', admin_title, 'adminPath', admin_path));
END;
$$;

CREATE FUNCTION stage2_payment_event() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE title TEXT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.status IS NOT DISTINCT FROM OLD.status AND NEW.needs_review IS NOT DISTINCT FROM OLD.needs_review THEN RETURN NEW; END IF;
  END IF;
  title := CASE WHEN NEW.needs_review THEN 'Pembayaran perlu diperiksa'
    WHEN NEW.status = 'PAID' THEN 'Pembayaran terverifikasi'
    WHEN NEW.status = 'FAILED' THEN 'Pembayaran gagal'
    WHEN NEW.status = 'EXPIRED' THEN 'Pembayaran kedaluwarsa'
    WHEN NEW.status = 'MANUAL_REVIEW' THEN 'Bukti transfer sedang diperiksa'
    ELSE NULL END;
  IF title IS NOT NULL THEN
    PERFORM stage2_notice(NEW.id_reservasi, NULL, title, title, '/pembayaran/transaksi');
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER stage2_payment AFTER INSERT OR UPDATE OF status, needs_review ON payment_attempts
  FOR EACH ROW EXECUTE FUNCTION stage2_payment_event();

CREATE FUNCTION stage2_hold_event() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status_pesanan = 'Menunggu Pembayaran' AND NEW.status_pesanan = 'Batal'
     AND NEW.batas_pembayaran <= CURRENT_TIMESTAMP THEN
    PERFORM stage2_notice(NEW.id_reservasi, NULL, 'Pesanan melewati batas pembayaran', NULL, '/pemesanan');
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER stage2_hold AFTER UPDATE OF status_pesanan ON reservations
  FOR EACH ROW EXECUTE FUNCTION stage2_hold_event();

CREATE FUNCTION stage2_cancellation_event() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE title TEXT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  END IF;
  title := CASE NEW.status WHEN 'PENDING' THEN 'Pengajuan pembatalan diterima'
    WHEN 'APPROVED' THEN 'Pembatalan disetujui' ELSE 'Pembatalan ditolak' END;
  PERFORM stage2_notice(NEW.id_reservasi, NULL, title, title, '/pembayaran/pembatalan');
  RETURN NEW;
END;
$$;
CREATE TRIGGER stage2_cancellation AFTER INSERT OR UPDATE OF status ON cancellation_requests
  FOR EACH ROW EXECUTE FUNCTION stage2_cancellation_event();

CREATE FUNCTION stage2_refund_event() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE title TEXT; reservation TEXT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  END IF;
  SELECT id_reservasi INTO reservation FROM cancellation_requests WHERE id_request = NEW.id_request;
  title := CASE NEW.status WHEN 'PROCESSING' THEN 'Refund sedang diproses'
    WHEN 'FAILED' THEN 'Refund perlu ditindaklanjuti' ELSE 'Pengembalian dana selesai' END;
  PERFORM stage2_notice(reservation, NULL, title, title, '/pembayaran/pembatalan');
  RETURN NEW;
END;
$$;
CREATE TRIGGER stage2_refund AFTER INSERT OR UPDATE OF status ON reservation_refunds
  FOR EACH ROW EXECUTE FUNCTION stage2_refund_event();

CREATE FUNCTION stage2_schedule_event() RETURNS TRIGGER LANGUAGE plpgsql AS $$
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
  PERFORM stage2_notice(NEW.id_reservasi, NULL, title, title, '/pemesanan/perubahan-jadwal');
  RETURN NEW;
END;
$$;
CREATE TRIGGER stage2_schedule AFTER INSERT OR UPDATE OF status, review_reason, credit_completed_at ON schedule_changes
  FOR EACH ROW EXECUTE FUNCTION stage2_schedule_event();

CREATE FUNCTION stage2_coupon_event() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  PERFORM stage2_notice(NULL, NEW.id_user, 'Kupon loyalitas tersedia', 'Kupon loyalitas diterbitkan', '/kebijakan');
  RETURN NEW;
END;
$$;
CREATE TRIGGER stage2_coupon AFTER INSERT ON loyalty_coupons FOR EACH ROW EXECUTE FUNCTION stage2_coupon_event();

CREATE FUNCTION stage2_ticket_event() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    PERFORM stage2_notice(NEW.id_reservasi, NULL,
      CASE WHEN NEW.status = 'RESOLVED' THEN 'Aduan diselesaikan' ELSE 'Status aduan diperbarui' END,
      NULL, '/aduan?id=' || NEW.id);
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER stage2_ticket AFTER UPDATE OF status ON complaint_tickets FOR EACH ROW EXECUTE FUNCTION stage2_ticket_event();

CREATE FUNCTION stage2_message_event() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE reservation TEXT;
BEGIN
  SELECT id_reservasi INTO reservation FROM complaint_tickets WHERE id = NEW.ticket_id;
  IF NEW.from_admin THEN
    PERFORM stage2_notice(reservation, NULL, 'Pengelola membalas aduan Anda', NULL, '/aduan?id=' || NEW.ticket_id);
  ELSE
    PERFORM stage2_notice(reservation, NULL, NULL, 'Pesan aduan dari tamu', '/aduan?id=' || NEW.ticket_id);
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER stage2_message AFTER INSERT ON complaint_messages FOR EACH ROW EXECUTE FUNCTION stage2_message_event();
