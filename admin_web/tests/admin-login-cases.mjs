import { test } from 'node:test';
import assert from 'node:assert/strict';

const decode = (text) => text.replaceAll('&amp;', '&').replaceAll('&quot;', '"').replaceAll('&#x27;', "'").replaceAll('&#39;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>');

async function nativeForm(app) {
  const page = await app.request('/login');
  assert.equal(page.status, 200);
  const html = await page.response.text();
  const form = html.match(/<form\b[^>]*>[\s\S]*?<\/form>/i)?.[0];
  assert.ok(form, 'Form harus tersedia pada HTML server sebelum JavaScript berjalan');
  assert.match(form, /method="post"/i);
  const data = new FormData();
  for (const input of form.matchAll(/<input\b[^>]*>/gi)) {
    if (!/type="hidden"/i.test(input[0])) continue;
    const name = input[0].match(/name="([^"]+)"/)?.[1];
    const value = input[0].match(/value="([^"]*)"/)?.[1] ?? '';
    if (name) data.append(decode(name), decode(value));
  }
  assert.ok([...data.keys()].some((key) => key.startsWith('$ACTION_')), 'Fallback POST harus memiliki referensi Server Action');
  return { page, html, form, data };
}

async function nativeSubmit(app, { email = 'admin@example.test', password = app.password, callbackUrl = '/dasbor', origin = app.base } = {}) {
  const { data } = await nativeForm(app);
  data.set('email', email); data.set('password', password); data.set('callbackUrl', callbackUrl);
  const response = await fetch(`${app.base}/login`, { method: 'POST', headers: { Origin: origin }, body: data, redirect: 'manual', signal: AbortSignal.timeout(45000) });
  const cookie = response.headers.getSetCookie().map((line) => line.split(';')[0]).join('; ');
  return { response, cookie, location: response.headers.get('location') };
}

export function registerAdminLoginTests(getApp) {
  test('Login: HTML server memakai POST dan form tersedia tanpa JavaScript', async () => {
    const { page, form } = await nativeForm(getApp());
    assert.equal(page.response.headers.get('referrer-policy'), 'strict-origin');
    assert.match(form, /name="email"/); assert.match(form, /name="password"/);
    assert.match(form, /<noscript>/);
  });

  test('Login: submit native tanpa JavaScript menghasilkan sesi dan membuka halaman admin', async () => {
    const app = getApp();
    const signed = await nativeSubmit(app, { callbackUrl: '/unit' });
    assert.equal(signed.response.status, 303);
    assert.equal(new URL(signed.location, app.base).pathname, '/login/complete');
    assert.ok(!signed.location.includes('password=') && !signed.location.includes('email='));
    const complete = await app.request(signed.location, { cookie: signed.cookie });
    assert.equal(complete.status, 303);
    assert.ok(complete.response.headers.get('location').startsWith('/'), 'Redirect harus mempertahankan hostname browser');
    assert.equal(new URL(complete.response.headers.get('location'), app.base).pathname, '/unit');
    assert.equal((await app.request('/unit', { cookie: signed.cookie })).status, 200);
    const session = await app.request('/api/auth/session', { cookie: signed.cookie });
    assert.equal(session.data.user.role, 'admin');
  });

  test('Login: password salah memberi pesan tanpa memasukkan kredensial ke URL', async () => {
    const app = getApp();
    const signed = await nativeSubmit(app, { password: `${app.password}-wrong` });
    assert.equal(signed.response.status, 303);
    const url = new URL(signed.location, app.base);
    assert.equal(url.searchParams.get('error'), 'CredentialsSignin');
    assert.equal(url.searchParams.has('password'), false); assert.equal(url.searchParams.has('email'), false);
    const page = await app.request(signed.location);
    assert.match(await page.response.text(), /Email atau kata sandi salah/);
  });

  test('Login: tamu tidak dapat menggunakan jalur POST native sebagai admin', async () => {
    const app = getApp();
    const signed = await nativeSubmit(app, { email: 'tamu1@example.test' });
    assert.equal(signed.response.status, 303);
    assert.equal(new URL(signed.location, app.base).searchParams.get('error'), 'CredentialsSignin');
    const session = await app.request('/api/auth/session', { cookie: signed.cookie });
    assert.ok(!session.data?.user);
  });

  test('Login: cookie sesi yang tidak dikirim browser menghasilkan pesan yang terlihat', async () => {
    const app = getApp();
    const signed = await nativeSubmit(app);
    assert.equal(signed.response.status, 303);
    const complete = await app.request(signed.location); // Sengaja tanpa cookie.
    const location = complete.response.headers.get('location');
    assert.equal(new URL(location, app.base).searchParams.get('error'), 'SessionNotSaved');
    const page = await app.request(location);
    const html = await page.response.text();
    assert.match(html, /role="alert"/); assert.match(html, /Browser belum dapat menyimpan sesi login/);
  });

  test('Login: callback eksternal dan halaman login tidak dapat membuat redirect berulang/keluar situs', async () => {
    const app = getApp();
    for (const callbackUrl of ['https://outside.example.test/', '//outside.example.test/', '/login']) {
      const signed = await nativeSubmit(app, { callbackUrl });
      assert.equal(signed.response.status, 303);
      const complete = await app.request(signed.location, { cookie: signed.cookie });
      const destination = new URL(complete.response.headers.get('location'), app.base);
      assert.equal(destination.origin, app.base); assert.equal(destination.pathname, '/dasbor');
    }
  });

  test('Login: Server Action menolak POST dari origin lain maupun Origin null', async () => {
    for (const origin of ['https://outside.example.test', 'null']) {
      const signed = await nativeSubmit(getApp(), { origin });
      assert.ok(signed.response.status >= 400);
      assert.equal(signed.response.headers.getSetCookie().some((line) => /^(?:__Secure-)?authjs\.session-token=/.test(line)), false);
    }
  });

  test('Login: URL lama yang mengandung kredensial dibersihkan sebelum form dirender', async () => {
    const app = getApp();
    const result = await app.request('/login?email=legacy%40example.test&password=unsafe-fixture-value');
    assert.equal(result.status, 307);
    const destination = new URL(result.response.headers.get('location'), app.base);
    assert.equal(destination.pathname, '/login');
    assert.equal(destination.searchParams.get('error'), 'UnsafeLoginRequest');
    assert.equal(destination.searchParams.has('password'), false); assert.equal(destination.searchParams.has('email'), false);
    assert.equal(result.response.headers.get('referrer-policy'), 'no-referrer');
    assert.equal((await result.response.text()).includes('unsafe-fixture-value'), false);
  });
}
