import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { connect, createServer } from 'node:net';
import { setTimeout as pause } from 'node:timers/promises';
import test from 'node:test';
import amqp from 'amqplib';
import { createEnvironment, reservationInput } from './support.mjs';

const brokerUrl = process.env.RABBITMQ_TEST_URL;

async function waitFor(read, message) {
  const deadline = Date.now() + 20000;
  do {
    const value = await read();
    if (value) return value;
    await pause(200);
  } while (Date.now() < deadline);
  assert.fail(message);
}

async function relay(broker) {
  let available = true;
  const sockets = new Set();
  const server = createServer(client => {
    if (!available) {
      client.destroy();
      return;
    }
    const upstream = connect(Number(broker.port || 5672), '127.0.0.1');
    sockets.add(client);
    client.on('error', () => upstream.destroy());
    upstream.on('error', () => client.destroy());
    client.on('close', () => { sockets.delete(client); upstream.destroy(); });
    upstream.on('close', () => client.destroy());
    client.pipe(upstream).pipe(client);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = new URL(broker);
  url.hostname = '127.0.0.1';
  url.port = String(server.address().port);
  return {
    url,
    setAvailable(value) {
      available = value;
      if (!available) for (const socket of sockets) socket.destroy();
    },
    async close() {
      this.setAvailable(false);
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    },
  };
}

test('RabbitMQ mengirim outbox, menduplikasi dengan aman, lalu pulih setelah broker terputus',
  { skip: !brokerUrl, timeout: 150000 }, async () => {
    const broker = new URL(brokerUrl);
    assert.equal(broker.protocol, 'amqp:');
    assert.ok(['127.0.0.1', 'localhost'].includes(broker.hostname), 'Broker uji harus lokal.');
    broker.hostname = '127.0.0.1';

    const queue = `wisma.stage2.qa.${randomUUID()}`;
    let app, worker, connection, channel, bridge;
    try {
      connection = await amqp.connect(broker.href, { timeout: 5000 });
      connection.on('error', () => {});
      channel = await connection.createConfirmChannel();
      channel.on('error', () => {});
      await channel.assertQueue(queue, { durable: true });
      bridge = await relay(broker);
      app = await createEnvironment({ portOverride: 3117 });
      worker = spawn(process.execPath, ['--import', 'tsx', 'scripts/stage2-worker.mjs'], {
        windowsHide: true,
        stdio: 'ignore',
        env: { ...app.env, RABBITMQ_URL: bridge.url.href, RABBITMQ_STAGE2_QUEUE: queue,
          NOTIFICATION_PUSH_WEBHOOK_URL: '', NOTIFICATION_PUSH_WEBHOOK_TOKEN: '', STAGE2_TEST_QUEUE: '' },
      });
      const guest = await app.login('tamu1@example.test');

      const waitForConsumer = () => waitFor(async () => (await channel.checkQueue(queue)).consumerCount,
        'Worker tidak terhubung ke RabbitMQ.');
      const newReservation = async unit => {
        const result = await app.reserve(guest, reservationInput(unit));
        assert.equal(result.status, 201);
        return result.data.data.id_reservasi;
      };
      const completedJob = id => waitFor(async () => {
        const { rows: [row] } = await app.pool.query(`
          SELECT id, attempts, published_until,
            (SELECT COUNT(*)::int FROM user_notices WHERE job_id = j.id) AS notices
          FROM outbox_jobs j WHERE kind = 'NOTICE' AND done_at IS NOT NULL
            AND payload->>'reservation' = $1 AND payload->>'guestTitle' = 'Anda membuat reservasi'`, [id]);
        return row;
      }, 'Notifikasi reservasi belum selesai.');

      await waitForConsumer();
      const firstId = await newReservation('UNT-900001');
      const first = await completedJob(firstId);
      assert.ok(first.published_until, 'Pekerjaan pertama harus melewati RabbitMQ.');
      assert.equal(first.notices, 1);

      channel.sendToQueue(queue, Buffer.from(String(first.id)), { persistent: true });
      await channel.waitForConfirms();
      await waitFor(async () => (await channel.checkQueue(queue)).messageCount === 0, 'Pengiriman ulang masih di antrean.');

      bridge.setAvailable(false);
      await waitFor(async () => (await channel.checkQueue(queue)).consumerCount === 0, 'Sambungan worker belum terputus.');
      const fallback = await completedJob(await newReservation('UNT-900002'));
      assert.equal(fallback.published_until, null);
      assert.equal(fallback.attempts, 1);
      assert.equal(fallback.notices, 1);

      bridge.setAvailable(true);
      await waitForConsumer();
      const recovered = await completedJob(await newReservation('UNT-900003'));
      assert.ok(recovered.published_until, 'Worker harus kembali menggunakan RabbitMQ.');
      assert.equal(recovered.notices, 1);
      const replayed = await completedJob(firstId);
      assert.equal(replayed.attempts, 1);
      assert.equal(replayed.notices, 1);
    } finally {
      if (worker?.pid && worker.exitCode === null && worker.signalCode === null) {
        const exited = once(worker, 'exit');
        worker.kill();
        await exited;
      }
      await bridge?.close();
      await channel?.deleteQueue(queue).catch(() => {});
      await connection?.close().catch(() => {});
      await app?.close();
    }
  });
