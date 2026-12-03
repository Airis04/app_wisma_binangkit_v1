import { createHash, timingSafeEqual, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { z } from "zod";

export class PaymentError extends Error {
  constructor(message: string, public status = 409, public code = "PAYMENT_CONFLICT",
    public diagnostic?: { trace_id: string; stage: string; provider_http_status?: number }) { super(message); }
}
export const CREATE_REJECTION_CODES = ["SNAP_AUTH_REJECTED", "SNAP_PERMISSION_REJECTED", "SNAP_VALIDATION_REJECTED"];
export function isCreateRejected(code: string | null | undefined) { return CREATE_REJECTION_CODES.includes(code ?? ""); }
export function paymentTrace(traceId: string, stage: string, data: { code?: string; http?: number; checkout_available?: boolean } = {}) {
  // Hanya metadata terpilih; jangan menambahkan payload, ID akun, key, atau URL.
  console.info("[payments]", JSON.stringify({ trace_id: traceId, stage, ...data }));
}
export const MIN_SNAP_REMAINING_MS = 5 * 60_000 + 15_000;
export const PROVIDER_TIMEOUT_MS = 8_000;

export function validateFinishUrl(value: string): string | null {
  try {
    const url = new URL(value);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      (isIP(url.hostname) === 4 && (/^10\./.test(url.hostname) || /^192\.168\./.test(url.hostname) || /^172\.(1[6-9]|2\d|3[01])\./.test(url.hostname)));
    if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) ||
      url.username || url.password || url.search || url.hash ||
      /(^|\.)example\.(com|org|net)$/.test(url.hostname) ||
      url.pathname !== '/api/payments/midtrans/return' || value.length > 255) return null;
    return url.href;
  } catch { return null; }
}

export function midtransFinishUrl(): string | null {
  const explicitFinish = process.env.MIDTRANS_FINISH_URL?.trim();
  if (explicitFinish) return validateFinishUrl(explicitFinish);
  // Use the configured origin. Request headers and query params cannot supply the callback.
  try {
    return validateFinishUrl(new URL('/api/payments/midtrans/return', process.env.AUTH_URL).href);
  } catch {
    return null;
  }
}

export function midtransConfig() {
  const serverKey = process.env.MIDTRANS_SERVER_KEY?.trim() ?? "";
  const signatureSecret = process.env.MIDTRANS_SIGNATURE_SECRET_KEY?.trim() ?? "";
  const sandbox = process.env.MIDTRANS_ENVIRONMENT === "sandbox";
  const ready = sandbox && !!serverKey && !!signatureSecret;
  const finishUrl = midtransFinishUrl();
  const enabled = process.env.MIDTRANS_ENABLED === "true" && ready && !!finishUrl;
  let testBase: string | undefined;
  // Tidak ada provider palsu pada database aplikasi atau host eksternal.
  if (process.env.WISMA_PAYMENT_TEST === "1" && process.env.MIDTRANS_TEST_BASE_URL) {
    const db = new URL(process.env.DATABASE_URL ?? "");
    const base = new URL(process.env.MIDTRANS_TEST_BASE_URL);
    if (db.pathname.startsWith("/wisma_pp_test_") && ["localhost", "127.0.0.1"].includes(db.hostname) &&
        base.protocol === "http:" && base.hostname === "127.0.0.1" && !base.username && !base.password) testBase = base.origin;
  }
  return { serverKey, signatureSecret, ready, enabled, finishUrl,
    merchantId: process.env.MIDTRANS_MERCHANT_ID?.trim(),
    snapBase: testBase ?? "https://app.sandbox.midtrans.com",
    apiBase: testBase ?? "https://api.sandbox.midtrans.com" };
}

export function verifySignature(body: { order_id: string; status_code: string; gross_amount: string; signature_key?: string }) {
  const config = midtransConfig();
  if (!config.ready) throw new PaymentError("Konfigurasi verifikasi pembayaran belum tersedia", 503, "NOT_CONFIGURED");
  // Access Keys sejak 28 Oktober 2026: Signature Secret Key, bukan Server Key.
  const expected = createHash("sha512").update(body.order_id + body.status_code + body.gross_amount + config.signatureSecret).digest();
  const signature = body.signature_key ?? "";
  return /^[a-fA-F0-9]{128}$/.test(signature) && timingSafeEqual(expected, Buffer.from(signature, "hex"));
}

export const providerStatusSchema = z.object({
  order_id: z.string().min(1).max(50), transaction_id: z.string().min(1).max(100),
  status_code: z.string().regex(/^\d{3}$/), gross_amount: z.string().regex(/^\d+(?:\.0{1,2})?$/),
  currency: z.literal("IDR"), transaction_status: z.string().min(1).max(30),
  payment_type: z.string().min(1).max(50), fraud_status: z.string().max(30).optional(),
  settlement_time: z.string().max(40).optional(), transaction_time: z.string().max(40).optional(),
  signature_key: z.string().optional(), merchant_id: z.string().optional(),
});
export type ProviderStatus = z.infer<typeof providerStatusSchema>;

export function parseProviderStatus(value: unknown): ProviderStatus {
  const parsed = providerStatusSchema.safeParse(value);
  if (!parsed.success) throw new PaymentError("Respons status pembayaran tidak valid", 422, "INVALID_PROVIDER_STATUS");
  const amount = Number(parsed.data.gross_amount);
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new PaymentError("Nominal pembayaran tidak valid", 422, "INVALID_AMOUNT");
  const merchant = midtransConfig().merchantId;
  if (merchant && parsed.data.merchant_id !== merchant) throw new PaymentError("Merchant pembayaran tidak cocok", 422, "MERCHANT_MISMATCH");
  return parsed.data;
}

async function providerFetch(url: string, init: RequestInit | undefined, traceId: string, stage: string): Promise<{ http: number; body: unknown }> {
  const config = midtransConfig();
  if (!config.ready) throw new PaymentError("Pembayaran otomatis belum dikonfigurasi", 503, "NOT_CONFIGURED");
  try {
    paymentTrace(traceId, stage + "_request");
    const response = await fetch(url, { ...init, cache: "no-store", redirect: "error",
      headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Basic ${Buffer.from(`${config.serverKey}:`).toString("base64")}` },
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS) });
    // Batasi respons; jangan masukkan body, token, atau kunci ke log/pesan error.
    const reader = response.body?.getReader();
    let text = "";
    if (reader) for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += Buffer.from(value).toString("utf8");
      if (text.length > 65_536) { await reader.cancel(); throw new PaymentError("Respons provider belum dapat dibaca.", 503, "PROVIDER_RESPONSE_TOO_LARGE", { trace_id: traceId, stage, provider_http_status: response.status }); }
    }
    paymentTrace(traceId, stage + "_response", { http: response.status });
    let body: unknown = null;
    try { body = JSON.parse(text); } catch { /* Status HTTP tetap dipertahankan, termasuk 401/403 non-JSON. */ }
    return { http: response.status, body };
  } catch (error) {
    if (error instanceof PaymentError) throw error;
    const code = error instanceof Error && ["TimeoutError", "AbortError"].includes(error.name) ? "PROVIDER_TIMEOUT" : "PROVIDER_NETWORK_ERROR";
    throw new PaymentError("Status provider belum dapat dipastikan. Periksa pesanan yang sama.", 503, code, { trace_id: traceId, stage });
  }
}

function rejectProvider(http: number, body: unknown, traceId: string, stage: "snap_create" | "status_read") {
  const prefix = stage === "snap_create" ? "SNAP" : "STATUS";
  const diagnostic = { trace_id: traceId, stage, provider_http_status: http };
  if (http === 401) throw new PaymentError("Pembayaran otomatis belum tersedia karena otorisasi penyedia ditolak. Hubungi pengelola.", 503, `${prefix}_AUTH_REJECTED`, diagnostic);
  if (http === 403) throw new PaymentError("Pembayaran otomatis belum tersedia karena izin penyedia belum sesuai. Hubungi pengelola.", 503, `${prefix}_PERMISSION_REJECTED`, diagnostic);
  if (stage === "snap_create" && [400, 422].includes(http)) {
    const errors = (body as { error_messages?: unknown })?.error_messages;
    const duplicate = Array.isArray(errors) && errors.some(error => typeof error === "string" && /duplicate|order.?id.*(?:used|taken|exist)/i.test(error));
    if (!duplicate) throw new PaymentError("Pembuatan pembayaran ditolak oleh penyedia. Hubungi pengelola untuk memeriksa pengaturan pembayaran.", 503, "SNAP_VALIDATION_REJECTED", diagnostic);
  }
}

export function isSandboxCheckoutUrl(value: string): boolean {
  try { const url = new URL(value); return url.protocol === "https:" && url.hostname === "app.sandbox.midtrans.com" &&
    !url.username && !url.password && !url.port && /^\/snap\/v\d+\/redirection\/[A-Za-z0-9-]+$/.test(url.pathname) && !url.search && !url.hash; }
  catch { return false; }
}

export async function createSnap(input: { orderId: string; amount: number; deadline: Date }, traceId = randomUUID()) {
  const config = midtransConfig();
  if (!config.finishUrl) throw new PaymentError("Alamat kembali pembayaran belum tersedia. Hubungi pengelola.", 503, "FINISH_URL_NOT_CONFIGURED");
  if (input.deadline.getTime() - Date.now() < MIN_SNAP_REMAINING_MS) throw new PaymentError("Sisa waktu kurang dari batas minimum Midtrans. Tenggat pesanan tidak diperpanjang.", 409, "INSUFFICIENT_HOLD");
  const start = new Date(Math.floor(input.deadline.getTime() / 1000) * 1000 - 15 * 60_000 + 7 * 60 * 60_000);
  const startTime = start.toISOString().slice(0, 19).replace("T", " ") + " +0700";
  const response = await providerFetch(`${midtransConfig().snapBase}/snap/v1/transactions`, { method: "POST", body: JSON.stringify({
    transaction_details: { order_id: input.orderId, gross_amount: input.amount },
    enabled_payments: ["bca_va", "bni_va", "permata_va"],
    callbacks: { finish: config.finishUrl },
    // Blanket expiry menambatkan halaman DAN metode pembayaran ke hold asli.
    // Jangan mengirim page_expiry relatif yang mengalahkan expiry ini.
    expiry: { start_time: startTime, unit: "minutes", duration: 15 },
  }) }, traceId, "snap_create");
  rejectProvider(response.http, response.body, traceId, "snap_create");
  const body = response.body as Record<string, unknown> | null;
  if (response.http !== 201 || !body || typeof body.token !== "string" || !body.token.length || body.token.length > 100 ||
      typeof body.redirect_url !== "string" || !isSandboxCheckoutUrl(body.redirect_url)) {
    // 400 duplicate pun belum membuktikan gagal; jangan buat order_id lain.
    throw new PaymentError("Pembayaran belum dapat dibuka. Periksa status pesanan yang sama.", 503, response.http === 201 ? "SNAP_RESPONSE_INVALID" : "SNAP_RESPONSE_UNKNOWN", { trace_id: traceId, stage: "snap_create", provider_http_status: response.http });
  }
  return { token: body.token, url: body.redirect_url };
}

export async function getProviderStatus(orderId: string, traceId = randomUUID()): Promise<ProviderStatus | null> {
  const result = await providerFetch(`${midtransConfig().apiBase}/v2/${encodeURIComponent(orderId)}/status`, undefined, traceId, "status_read");
  rejectProvider(result.http, result.body, traceId, "status_read");
  const body = result.body as Record<string, unknown> | null;
  if (result.http === 404 || (result.http === 200 && body?.status_code === "404")) return null;
  if (result.http !== 200 || body?.status_code === "401") throw new PaymentError("Provider belum dapat diperiksa", 503, "PROVIDER_UNAVAILABLE");
  const status = parseProviderStatus(result.body);
  if (status.signature_key && !verifySignature(status)) throw new PaymentError("Signature respons provider tidak valid", 503, "INVALID_SIGNATURE");
  return status;
}

export function providerPaidTime(value?: string): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(value.replace(" ", "T") + "+07:00");
  if (!Number.isFinite(+date) || +date > Date.now() + 60_000) return null;
  return new Date(+date + 7 * 60 * 60_000).toISOString().slice(0,19).replace("T", " ") === value ? date : null;
}
