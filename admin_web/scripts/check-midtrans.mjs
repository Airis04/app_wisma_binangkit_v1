// Probe otorisasi sandbox tanpa reservasi, order_id, nominal, atau data pelanggan.
// Tidak menulis DB dan tidak mencetak body/credential/URL checkout.
import { classifyProbe } from './midtrans-probe-result.mjs';
const required = ['MIDTRANS_SERVER_KEY', 'MIDTRANS_SIGNATURE_SECRET_KEY'];
if (process.env.MIDTRANS_ENVIRONMENT !== 'sandbox' || required.some(key => !process.env[key]?.trim())) {
  console.error('Lengkapi environment sandbox dan kedua key pada .env.sandbox.local. Nilai key tidak ditampilkan.');
  process.exitCode = 1;
} else {
  for (const [operation, url, method, body] of [
    ['core_status', 'https://api.sandbox.midtrans.com/v2/WB-CONNECTION-CHECK/status', 'GET', undefined],
    ['snap_validation_no_order', 'https://app.sandbox.midtrans.com/snap/v1/transactions', 'POST', JSON.stringify({ transaction_details: {} })],
  ]) {
    try {
      const response = await fetch(url, { method, body, redirect: 'error', signal: AbortSignal.timeout(8000),
        headers: { Accept: 'application/json', 'Content-Type': 'application/json',
          Authorization: `Basic ${Buffer.from(process.env.MIDTRANS_SERVER_KEY.trim() + ':').toString('base64')}` } });
      const text = await response.text();
      if (text.length > 65_536) throw new Error('Response too large');
      let payload = null;
      try { payload = JSON.parse(text); } catch { /* Jangan cetak respons mentah. */ }
      const classification = classifyProbe(operation, response.status, payload);
      console.log(JSON.stringify({ operation, http: response.status,
        result: classification.result, provider_status_code: classification.provider_status_code }));
      if (!classification.expected) process.exitCode = 1;
    } catch {
      console.error(JSON.stringify({ operation, result: 'NETWORK_OR_TIMEOUT' })); process.exitCode = 1;
    }
  }
  console.log('Probe ini tidak membuktikan checkout berhasil. Setelah mengganti key, restart sesi sandbox secara terencana agar proses membaca konfigurasi baru.');
}
