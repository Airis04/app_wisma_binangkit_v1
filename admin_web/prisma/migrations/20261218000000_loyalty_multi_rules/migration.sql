-- Beberapa aturan loyalitas aktif sekaligus: hitungan hadiah dipisah per aturan (rule_stays = jumlah masa inap aturan).
-- 0 berarti kupon lama yang tidak bisa ditelusuri ke aturan tertentu.
ALTER TABLE loyalty_coupons ADD COLUMN rule_stays INTEGER NOT NULL DEFAULT 0;

-- Kupon yang sudah terbit dihubungkan ke aturan yang berlaku saat kupon dibuat.
UPDATE loyalty_coupons c SET rule_stays = r.stays
FROM (
  SELECT c2.id, (
    SELECT (p.settings->>'stays')::int FROM policy_revisions p
    WHERE p.kind = 'LOYALTY' AND p.created_at <= c2.created_at AND (p.settings->>'stays') ~ '^[0-9]+$'
    ORDER BY p.id DESC LIMIT 1) AS stays
  FROM loyalty_coupons c2
) r
WHERE c.id = r.id AND r.stays IS NOT NULL;

ALTER TABLE loyalty_coupons DROP CONSTRAINT loyalty_coupons_id_user_reward_index_key;
ALTER TABLE loyalty_coupons ADD CONSTRAINT loyalty_coupons_id_user_rule_stays_reward_index_key UNIQUE (id_user, rule_stays, reward_index);
