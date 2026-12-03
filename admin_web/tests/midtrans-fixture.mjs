import { createServer } from 'node:http';
import { createHash, randomUUID, randomBytes } from 'node:crypto';

export function wibTime(date = new Date()) {
  return new Date(+date + 7 * 3600000).toISOString().slice(0,19).replace('T', ' ');
}
export async function createMidtransFixture() {
  const serverKey = randomBytes(24).toString('hex'), signatureSecret = randomBytes(24).toString('hex');
  const orders = new Map();
  const state = { snapCalls: 0, statusCalls: 0, dropNext: false, delayCreate: 0, delayStatus: 0, unavailable: false, createHttp: null, createBody: null, statusHttp: null };
  const sign = (body, key = signatureSecret) => ({ ...body, signature_key: createHash('sha512').update(body.order_id + body.status_code + body.gross_amount + key).digest('hex') });
  function status(orderId, changes = {}) {
    const order = orders.get(orderId);
    if (!order) throw new Error('Order fixture tidak tersedia');
    order.status = { order_id: orderId, transaction_id: order.status?.transaction_id ?? randomUUID(),
      status_code: '200', gross_amount: order.amount.toFixed(2), currency: 'IDR', payment_type: 'bank_transfer',
      merchant_id: 'TEST-MERCHANT', transaction_time: wibTime(), transaction_status: 'pending', ...changes };
    return sign(order.status);
  }
  const server = createServer(async (req, res) => {
    const reply = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (req.headers.authorization !== `Basic ${Buffer.from(serverKey + ':').toString('base64')}`) return reply(401, { status_code: '401' });
    if (state.unavailable) return reply(503, { status_code: '503' });
    if (req.method === 'POST' && req.url === '/snap/v1/transactions') {
      state.snapCalls++;
      if (state.createHttp) return reply(state.createHttp, state.createBody ?? { error_messages: ['fixture rejection'] });
      let text = ''; for await (const chunk of req) text += chunk;
      const input = JSON.parse(text), id = input.transaction_details.order_id;
      const previous = orders.get(id);
      if (previous?.status) return reply(400, { error_messages: ['duplicate order'] });
      const token = randomUUID();
      orders.set(id, { amount: input.transaction_details.gross_amount, input, token, generations: (previous?.generations ?? 0) + 1 });
      if (state.delayCreate) await new Promise(resolve => setTimeout(resolve, state.delayCreate));
      if (state.dropNext) { state.dropNext = false; req.socket.destroy(); return; }
      return reply(201, { token, redirect_url: `https://app.sandbox.midtrans.com/snap/v3/redirection/${token}` });
    }
    const match = /^\/v2\/([^/]+)\/status$/.exec(req.url ?? '');
    if (req.method === 'GET' && match) {
      state.statusCalls++;
      if (state.statusHttp) return reply(state.statusHttp, { status_code: String(state.statusHttp) });
      if (state.delayStatus) await new Promise(resolve => setTimeout(resolve, state.delayStatus));
      const order = orders.get(decodeURIComponent(match[1]));
      return order?.status ? reply(200, sign(order.status)) : reply(404, { status_code: '404', status_message: 'not found' });
    }
    reply(404, { status_code: '404' });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { orders, state, status, sign, serverKey, signatureSecret,
    env: { MIDTRANS_ENABLED: 'true', MIDTRANS_ENVIRONMENT: 'sandbox', MIDTRANS_SERVER_KEY: serverKey,
      MIDTRANS_SIGNATURE_SECRET_KEY: signatureSecret, MIDTRANS_MERCHANT_ID: 'TEST-MERCHANT',
      WISMA_PAYMENT_TEST: '1', MIDTRANS_TEST_BASE_URL: `http://127.0.0.1:${server.address().port}` },
    close: () => new Promise(resolve => server.close(resolve)),
  };
}
