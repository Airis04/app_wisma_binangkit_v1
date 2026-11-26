import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile, mkdir } from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createEnvironment } from './support.mjs';

const edge = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].find(existsSync);
const lan = Object.values(networkInterfaces()).flatMap((entries) => entries ?? [])
  .find(({ family, internal, address }) => family === 'IPv4' && !internal &&
    (address.startsWith('192.168.') || address.startsWith('10.') || /^172\.(1[6-9]|2\d|3[01])\./.test(address)))?.address;
let app;
before(async () => { if (edge) app = await createEnvironment({ bindHost: '0.0.0.0' }); });
after(async () => { await app?.close(); });

class DevTools {
  constructor(url) {
    this.socket = new WebSocket(url);
    this.nextId = 0; this.pending = new Map(); this.listeners = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.socket.addEventListener('open', resolve, { once: true });
      this.socket.addEventListener('error', () => reject(new Error('Koneksi DevTools gagal')), { once: true });
    });
    this.socket.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data);
      if (message.id) {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        this.pending.delete(message.id); clearTimeout(pending.timer);
        if (message.error) pending.reject(new Error(`Perintah DevTools gagal: ${pending.method}`));
        else pending.resolve(message.result);
      } else {
        for (const listener of this.listeners.get(message.method) ?? []) listener(message.params);
      }
    });
  }
  on(method, listener) {
    const list = this.listeners.get(method) ?? []; list.push(listener); this.listeners.set(method, list);
  }
  async send(method, params = {}) {
    await this.ready;
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`DevTools timeout: ${method}`)); }, 15000);
      this.pending.set(id, { resolve, reject, timer, method });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    this.socket.close();
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(new Error('DevTools ditutup')); }
    this.pending.clear();
  }
}

async function waitUntil(check, message, timeout = 45000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const result = await check(); if (result) return result;
    await delay(150);
  }
  throw new Error(message);
}

async function runBrowser({ javascript, callbackUrl }) {
  const profile = path.join(app.root, `edge-${javascript ? 'javascript' : 'native'}`);
  await mkdir(profile, { recursive: true });
  const child = spawn(edge, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'],
  { windowsHide: true, stdio: 'ignore' });
  let startupError;
  child.on('error', (error) => { startupError = error; });
  let devtools;
  try {
    const port = await waitUntil(async () => {
      if (startupError || child.exitCode !== null) throw new Error('Edge tidak dapat dimulai');
      try { return Number((await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { return null; }
    }, 'Edge tidak membuka DevTools', 30000);
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    devtools = new DevTools(targets.find((target) => target.type === 'page').webSocketDebuggerUrl);
    await devtools.send('Page.enable'); await devtools.send('Network.enable'); await devtools.send('DOM.enable');
    await devtools.send('Emulation.setScriptExecutionDisabled', { value: !javascript });
    const headers = new Map(), posts = new Map(), blockedDev = [];
    const originHeader = (values) => Object.entries(values).find(([name]) => name.toLowerCase() === 'origin')?.[1];
    devtools.on('Network.requestWillBeSentExtraInfo', ({ requestId, headers: values }) => {
      const origin = originHeader(values);
      if (origin !== undefined) { headers.set(requestId, origin); if (posts.has(requestId)) posts.get(requestId).origin = origin; }
    });
    let sensitiveQuery = false;
    devtools.on('Network.requestWillBeSent', ({ requestId, request }) => {
      const url = new URL(request.url);
      if (url.searchParams.has('password') || url.searchParams.has('email')) sensitiveQuery = true;
      if (request.method === 'POST' && ['/login', '/api/auth/callback/credentials'].includes(url.pathname)) {
        posts.set(requestId, { pathname: url.pathname, origin: headers.get(requestId) ?? originHeader(request.headers) });
      }
    });
    devtools.on('Network.responseReceived', ({ response }) => {
      if (response.status === 403 && /\/(?:_next|__nextjs)/.test(new URL(response.url).pathname)) blockedDev.push(response.status);
    });
    devtools.on('Network.webSocketHandshakeResponseReceived', ({ response }) => {
      if (response.status === 403) blockedDev.push(response.status);
    });
    const base = lan ? `http://${lan}:${new URL(app.base).port}` : app.base;
    await devtools.send('Page.navigate', { url: `${base}/login?callbackUrl=${encodeURIComponent(callbackUrl)}` });
    const query = async (selector) => {
      const { root } = await devtools.send('DOM.getDocument', { depth: 0 });
      return (await devtools.send('DOM.querySelector', { nodeId: root.nodeId, selector })).nodeId;
    };
    await waitUntil(async () => { try { return await query('form input[name="email"]'); } catch { return false; } }, 'Form login tidak muncul');
    if (javascript) {
      await waitUntil(async () => {
        const { result } = await devtools.send('Runtime.evaluate', { returnByValue: true, expression:
          '(()=>{const f=document.querySelector("form");return !!f && Object.getOwnPropertyNames(f).some(k=>k.startsWith("__reactProps$") && typeof f[k]?.onSubmit==="function")})()' });
        return result.value;
      }, 'Form JavaScript tidak terhidrasi');
    }
    for (const [selector, text] of [['input[name="email"]', 'admin@example.test'], ['input[name="password"]', app.password]]) {
      await devtools.send('DOM.focus', { nodeId: await query(selector) });
      await devtools.send('Input.insertText', { text }); // Password fixture hanya di memori, tidak dicetak.
    }
    const submit = await query('button[type="submit"]');
    await devtools.send('DOM.scrollIntoViewIfNeeded', { nodeId: submit });
    const { model } = await devtools.send('DOM.getBoxModel', { nodeId: submit });
    const x = (model.content[0] + model.content[2]) / 2, y = (model.content[1] + model.content[5]) / 2;
    await devtools.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await devtools.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await waitUntil(async () => {
      const { entries, currentIndex } = await devtools.send('Page.getNavigationHistory');
      const url = new URL(entries[currentIndex].url);
      assert.equal(url.searchParams.has('password'), false);
      return url.origin === base && url.pathname === callbackUrl;
    }, 'Browser tidak mencapai halaman admin dengan hostname yang sama');
    const submitted = [...posts.values()];
    assert.ok(submitted.length > 0, 'Browser harus benar-benar mengirim login');
    assert.ok(submitted.every((entry) => entry.origin === base), 'Origin POST browser harus origin sebenarnya, bukan null');
    assert.ok(submitted.some((entry) => entry.pathname === (javascript ? '/api/auth/callback/credentials' : '/login')));
    assert.equal(sensitiveQuery, false); assert.equal(blockedDev.length, 0);
  } finally {
    devtools?.close();
    if (child.exitCode === null) spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  }
}

test('Edge nyata: form native tanpa JavaScript mempertahankan Origin dan sesi pada host LAN', { skip: !edge }, async () => {
  await runBrowser({ javascript: false, callbackUrl: '/dasbor' });
});
test('Edge nyata: login JavaScript menuju admin pada host LAN tanpa resource dev diblokir', { skip: !edge }, async () => {
  await runBrowser({ javascript: true, callbackUrl: '/unit' });
});

test('Resource development mengizinkan host LAN mesin ini dan menolak host eksternal', { skip: !edge || !lan }, async () => {
  const page = await app.request('/login');
  const html = await page.response.text();
  const resource = html.match(/<script[^>]+src="([^"?]+\/[^"?]+\.js(?:\?[^" ]*)?)"/)?.[1];
  assert.ok(resource);
  assert.equal((await app.request(decodeURIComponent(resource.replaceAll('&amp;', '&')), { headers: { Origin: `http://${lan}:3108` } })).status, 200);
  assert.equal((await app.request(decodeURIComponent(resource.replaceAll('&amp;', '&')), { headers: { Origin: 'https://outside.example.test' } })).status, 403);
});
