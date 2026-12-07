import { randomBytes } from 'node:crypto';
import { readFile, readdir, mkdir, writeFile, appendFile } from 'node:fs/promises';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { Pool } from 'pg';
import bcrypt from 'bcrypt';
import sharp from 'sharp';
import { config } from 'dotenv';

config({ quiet: true });

export class MigrationStartupError extends Error {
  constructor(migration, cause) {
    const sqlState = typeof cause?.code === 'string' && /^[0-9A-Z]{5}$/.test(cause.code) ? cause.code : null;
    super(`Migration ${migration} gagal${sqlState ? ` (SQLSTATE ${sqlState})` : ''}.`, { cause });
  }
}

export async function createEnvironment({ production = false, developmentArgs = ['--webpack'], bindHost = '127.0.0.1', envOverrides = {}, portOverride } = {}) {
  const source = new URL(process.env.DATABASE_URL);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(source.hostname)) {
    throw new Error('Pengujian hanya diizinkan melalui PostgreSQL lokal.');
  }
  const name = `wisma_pp_test_${Date.now()}_${randomBytes(3).toString('hex')}`;
  let closed = false;
  const control = new Pool({ connectionString: source.toString() });
  const logPoolError = error => {
    if (!closed) console.error('Koneksi idle PostgreSQL uji terputus.', error.code ?? 'PG_IDLE');
  };
  control.on('error', logPoolError);
  try {
    await control.query(`CREATE DATABASE "${name}"`);
  } catch (error) {
    await control.end();
    throw error;
  }
  const testUrl = new URL(source);
  testUrl.pathname = `/${name}`;
  // Fixture sengaja memakai zona non-UTC; aplikasi wajib membaca instant dengan benar.
  const pool = new Pool({ connectionString: testUrl.toString(), options: '-c timezone=Asia/Jakarta' });
  pool.on('error', logPoolError);
  const root = path.resolve('../.tmp', name);
  let server;
  let logs = '';
  async function close() {
    if (closed) return;
    closed = true;
    if (server?.pid && server.exitCode === null) {
      if (process.platform === 'win32') spawnSync('taskkill.exe', ['/PID', String(server.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      else server.kill('SIGTERM');
      await Promise.race([new Promise((resolve) => server.once('exit', resolve)), delay(5000)]);
    }
    try {
      await pool.end();
      await control.query(`DROP DATABASE "${name}" WITH (FORCE)`);
    } finally {
      await control.end();
      await writeFile(path.join(root, 'server.log'), logs).catch(() => {});
    }
  }
  try {
  await mkdir(root, { recursive: true });
  const migrations = (await readdir('prisma/migrations')).filter((f) => /^\d/.test(f)).sort();
  for (const migration of migrations) {
    try {
      await pool.query(await readFile(`prisma/migrations/${migration}/migration.sql`, 'utf8'));
    } catch (error) {
      throw new MigrationStartupError(migration, error);
    }
  }
  const password = randomBytes(18).toString('hex');
  const hash = await bcrypt.hash(password, 10);
  for (const [id, email, role] of [
    ['USR-900001', 'tamu1@example.test', 'tamu'],
    ['USR-900002', 'tamu2@example.test', 'tamu'],
    ['USR-900003', 'admin@example.test', 'admin'],
  ]) {
    await pool.query('INSERT INTO users(id_user,nama_lengkap,email,password,no_telepon,role) VALUES($1,$2,$3,$4,$5,$6)',
      [id, 'Pengguna Uji', email, hash, '081234567890', role]);
  }
  for (let i = 1; i <= 8; i++) {
    await pool.query('INSERT INTO units(id_unit,nama_unit,kategori,harga_per_malam,kapasitas,fasilitas) VALUES($1,$2,$3,$4,$5,$6)',
      [`UNT-90000${i}`, `Unit Uji ${i}`, 'Kamar Luar', 200000, 2, 'WiFi']);
  }
  const port = portOverride ?? (production ? 3107 : 3108);
  const distDir = process.env.WISMA_TEST_DIST_DIR ?? '.next-pp-test';
  let testTsconfig;
  if (distDir.startsWith('.tmp/')) {
    // Isolasi cache dan perubahan tsconfig otomatis Next dari server sandbox pengguna.
    if (!/^\.tmp\/next-[a-z-]+$/.test(distDir)) throw new Error('Direktori build uji tidak valid');
    await mkdir('.tmp', { recursive: true });
    testTsconfig = `${distDir}-tsconfig.json`;
    await writeFile(testTsconfig, JSON.stringify({ extends: '../tsconfig.json', compilerOptions: { baseUrl: '..', paths: { '@/*': ['./*'] } } }));
  }
  const env = {
    ...process.env, DATABASE_URL: testUrl.toString(),
    AUTH_SECRET: randomBytes(32).toString('hex'), MOBILE_JWT_SECRET: randomBytes(32).toString('hex'),
    AUTH_TRUST_HOST: 'true', AUTH_URL: `http://127.0.0.1:${port}`,
    PRIVATE_STORAGE_DIR: path.join(root, 'private'),
    PASSWORD_RESET_DELIVERY: 'file', NEXT_TELEMETRY_DISABLED: '1',
    WISMA_TEST_DIST_DIR: distDir,
    ...(testTsconfig ? { WISMA_TEST_TSCONFIG: testTsconfig } : {}),
    MIDTRANS_ENABLED: 'false', MIDTRANS_SERVER_KEY: '', MIDTRANS_SIGNATURE_SECRET_KEY: '', MIDTRANS_ENVIRONMENT: 'sandbox',
    ...envOverrides,
  };
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', ...(production ? ['start'] : ['dev', ...developmentArgs]), '--hostname', bindHost, '--port', String(port)], {
    cwd: process.cwd(), env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let startupError;
  server.on('error', (error) => { startupError = error; });
  const log = (data) => { logs += data.toString(); appendFile(path.join(root, 'server.log'), data).catch(() => {}); };
  server.stdout.on('data', log);
  server.stderr.on('data', log);
  const base = `http://127.0.0.1:${port}`;
  const startupDeadline = Date.now() + 150000;
  for (;;) {
    if (startupError) throw startupError;
    if (server.exitCode !== null) throw new Error(`Server uji berhenti (${server.exitCode}).`);
    try { if ((await fetch(`${base}/api/mobile/units`, { signal: AbortSignal.timeout(10000) })).ok) break; } catch { /* startup */ }
    if (Date.now() > startupDeadline) throw new Error('Server uji tidak siap; periksa log di .tmp.');
    await delay(1000);
  }
  async function request(route, { token, cookie, method = 'GET', body, headers = {} } = {}) {
    const response = await fetch(`${base}${route}`, {
      method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(cookie ? { Cookie: cookie } : {}),
        ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
      redirect: 'manual',
      signal: AbortSignal.timeout(45000),
    });
    const type = response.headers.get('content-type') ?? '';
    const data = method !== 'HEAD' && type.includes('application/json') ? await response.json() : null;
    return { response, status: response.status, data };
  }
  async function login(email) {
    const result = await request('/api/mobile/auth/login', { method: 'POST', body: { email, password } });
    if (result.status !== 200) throw new Error(`Login fixture gagal: ${result.status}`);
    return result.data.data.token;
  }
  async function adminLogin() {
    const csrf = await fetch(`${base}/api/auth/csrf`, { signal: AbortSignal.timeout(45000) });
    const cookies = new Map();
    const absorb = (response) => response.headers.getSetCookie().forEach((line) => {
      const pair = line.split(';')[0]; const index = pair.indexOf('='); cookies.set(pair.slice(0, index), pair.slice(index + 1));
    });
    const cookie = () => [...cookies].map(([key, value]) => `${key}=${value}`).join('; ');
    absorb(csrf);
    const csrfToken = (await csrf.json()).csrfToken;
    const result = await fetch(`${base}/api/auth/callback/credentials`, { method: 'POST', redirect: 'manual',
      headers: { Cookie: cookie(), 'Content-Type': 'application/x-www-form-urlencoded', 'X-Auth-Return-Redirect': '1', Origin: base },
      body: new URLSearchParams({ csrfToken, email: 'admin@example.test', password, callbackUrl: `${base}/dasbor` }),
    });
    absorb(result);
    return cookie();
  }
  async function adminCall(action, args, cookie, page = '/dasbor') {
    await fetch(`${base}${page}`, { headers: { Cookie: cookie ?? '' }, signal: AbortSignal.timeout(45000) });
    const manifest = JSON.parse(await readFile(`${distDir}${production ? '' : '/dev'}/server/server-reference-manifest.json`, 'utf8'));
    const entry = Object.entries(manifest.node).find(([, value]) => value.exportedName === action);
    if (!entry) throw new Error('Server Action uji tidak ditemukan');
    const response = await fetch(`${base}${page}`, { method: 'POST', headers: {
      Cookie: cookie ?? '', 'Next-Action': entry[0], 'Content-Type': 'text/plain;charset=UTF-8', Origin: base,
    }, body: JSON.stringify(args), signal: AbortSignal.timeout(45000) });
    const text = await response.text();
    return { status: response.status, success: text.includes('"ok":true'), text };
  }
  async function adminAction(action, id, cookie) {
    return adminCall(action, [id], cookie);
  }
  async function quote(token, input) {
    return request('/api/mobile/reservations/check-availability', { method: 'POST', token, body: input });
  }
  async function reserve(token, input, key = randomBytes(16).toString('hex')) {
    const pricing = await quote(token, input);
    if (pricing.status !== 200) return pricing;
    return request('/api/mobile/reservations', { method: 'POST', token,
      body: { ...input, quote_token: pricing.data.data.quote_token ?? undefined }, headers: { 'Idempotency-Key': key } });
  }
  const image = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#ffffff' } }).png().toBuffer();
  async function upload(id, token, valid = true) {
    const body = new FormData();
    body.set('bukti_bayar', new Blob([valid ? image : Buffer.from('invalid')], { type: 'image/png' }), 'proof.png');
    return request(`/api/mobile/reservations/${id}/bukti-bayar`, { method: 'POST', token, body });
  }
  return { pool, root, request, login, upload, adminLogin, adminAction, adminCall, quote, reserve, env, password, base, server,
    close,
  };
  } catch (error) {
    if (error instanceof MigrationStartupError) logs += `${error.message}\n`;
    await close().catch(() => console.error('Pembersihan database sementara belum dapat diselesaikan.'));
    throw error;
  }
}

export function reservationInput(unit = 'UNT-900001', start = '2030-06-10', end = '2030-06-12') {
  return { id_unit: unit, tgl_checkin: start, tgl_checkout: end };
}
