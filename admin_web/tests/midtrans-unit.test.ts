import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { midtransConfig, verifySignature, isSandboxCheckoutUrl, providerPaidTime, createSnap, PaymentError, validateFinishUrl } from "../lib/midtrans";

test("Konfigurasi default tertutup, key lengkap dan sandbox eksplisit diperlukan", () => {
  const before = { ...process.env };
  try {
    delete process.env.MIDTRANS_ENABLED; delete process.env.MIDTRANS_SERVER_KEY; delete process.env.MIDTRANS_SIGNATURE_SECRET_KEY;
    assert.equal(midtransConfig().enabled, false);
    Object.assign(process.env, { MIDTRANS_ENABLED: "true", MIDTRANS_ENVIRONMENT: "production", MIDTRANS_SERVER_KEY: "test-server", MIDTRANS_SIGNATURE_SECRET_KEY: "test-signature" });
    assert.equal(midtransConfig().enabled, false);
    process.env.MIDTRANS_FINISH_URL = 'http://127.0.0.1:3108/api/payments/midtrans/return';
    process.env.MIDTRANS_ENVIRONMENT = "sandbox"; assert.equal(midtransConfig().enabled, true);
    delete process.env.MIDTRANS_SIGNATURE_SECRET_KEY; assert.equal(midtransConfig().ready, false);
  } finally { process.env = before; }
});
test("Signature Secret Key diperlukan dan perbandingan menerima hanya SHA512 lengkap", () => {
  const before = { ...process.env };
  try {
    Object.assign(process.env, { MIDTRANS_ENVIRONMENT: "sandbox", MIDTRANS_SERVER_KEY: "test-server", MIDTRANS_SIGNATURE_SECRET_KEY: "test-signature" });
    const body = { order_id: "fixture-order", status_code: "200", gross_amount: "400000.00" };
    const signature_key = createHash("sha512").update(body.order_id + body.status_code + body.gross_amount + "test-signature").digest("hex");
    assert.equal(verifySignature({ ...body, signature_key }), true);
    assert.equal(verifySignature({ ...body, signature_key: "abc" }), false);
    assert.equal(verifySignature({ ...body, gross_amount: "1.00", signature_key }), false);
  } finally { process.env = before; }
});
test("URL redirect terbatas ke checkout sandbox; waktu provider WIB divalidasi ketat", () => {
  assert.equal(isSandboxCheckoutUrl("https://app.sandbox.midtrans.com/snap/v3/redirection/fixture"), true);
  for (const bad of ["http://app.sandbox.midtrans.com/snap/v3/redirection/fixture", "https://evil.example/snap/v3/redirection/fixture", "https://app.sandbox.midtrans.com/snap/v3/redirection/fixture?paid=1"]) assert.equal(isSandboxCheckoutUrl(bad), false);
  assert.equal(providerPaidTime("2020-01-01 07:00:00")?.toISOString(), "2020-01-01T00:00:00.000Z");
  assert.equal(providerPaidTime("2020-02-30 07:00:00"), null);
  assert.equal(providerPaidTime("2099-01-01 07:00:00"), null);
});

test("Timeout create berbeda dari 401 non-JSON; diagnostik tidak membawa rahasia", async () => {
  const before={...process.env}, originalFetch=globalThis.fetch;
  try {
    Object.assign(process.env,{MIDTRANS_ENVIRONMENT:'sandbox',MIDTRANS_SERVER_KEY:'private-test-key',MIDTRANS_SIGNATURE_SECRET_KEY:'private-signature',MIDTRANS_FINISH_URL:'http://127.0.0.1:3108/api/payments/midtrans/return'});
    const input={orderId:'fixture-order',amount:200000,deadline:new Date(Date.now()+14*60000)};
    globalThis.fetch=async()=>{throw new DOMException('timeout','TimeoutError');};
    await assert.rejects(createSnap(input), (error: unknown)=>error instanceof PaymentError&&error.code==='PROVIDER_TIMEOUT'&&error.diagnostic?.stage==='snap_create');
    globalThis.fetch=async()=>new Response('<html>unauthorized</html>',{status:401});
    await assert.rejects(createSnap(input),(error: unknown)=>{
      assert.ok(error instanceof PaymentError); assert.equal(error.code,'SNAP_AUTH_REJECTED');
      assert.equal(error.diagnostic?.provider_http_status,401);
      assert.ok(!JSON.stringify(error).includes('private-test-key'));return true;
    });
  } finally {globalThis.fetch=originalFetch;process.env=before;}
});

test('Finish URL harus route yang diimplementasikan; origin terkonfigurasi tidak berasal dari request klien', () => {
  assert.equal(validateFinishUrl('http://127.0.0.1:3109/api/payments/midtrans/return'),'http://127.0.0.1:3109/api/payments/midtrans/return');
  assert.ok(validateFinishUrl('https://payments.wismabinangkit.com/api/payments/midtrans/return'));
  for (const bad of ['https://example.com/api/payments/midtrans/return','https://example.com/','javascript:alert(1)','http://public.example.net/api/payments/midtrans/return','https://payments.wismabinangkit.com/api/payments/midtrans/return?order_id=private','https://user:pass@payments.wismabinangkit.com/api/payments/midtrans/return']) assert.equal(validateFinishUrl(bad),null);
  assert.equal(validateFinishUrl('http://10.evil.test/api/payments/midtrans/return'),null);
  const before={...process.env};
  try {
    delete process.env.MIDTRANS_FINISH_URL; process.env.AUTH_URL='http://127.0.0.1:3112';
    assert.equal(midtransConfig().finishUrl,'http://127.0.0.1:3112/api/payments/midtrans/return');
    process.env.MIDTRANS_FINISH_URL='https://example.com/';
    assert.equal(midtransConfig().finishUrl,null);
  } finally {process.env=before;}
});
