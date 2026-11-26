import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createEnvironment } from './support.mjs';

const { scripts } = JSON.parse(await readFile('package.json', 'utf8'));
const [command, mode, ...developmentArgs] = scripts.dev.split(/\s+/);
assert.equal(command, 'next');
assert.equal(mode, 'dev');

// Dua boot memakai cache development yang sama: memeriksa startup dan restart
// dengan argumen sebenarnya dari npm run dev, bukan bundler khusus tes.
for (const boot of [1, 2]) {
  test(`npm run dev boot ${boot}: halaman login dan API autentikasi tersedia setelah startup/restart`, async () => {
    const app = await createEnvironment({ developmentArgs });
    try {
      const page = await app.request('/login');
      assert.equal(page.status, 200);
      assert.match(await page.response.text(), /Wisma Binangkit/);
      const session = await app.request('/api/auth/session');
      assert.equal(session.status, 200);
      assert.match(session.response.headers.get('content-type'), /application\/json/);
      const csrf = await app.request('/api/auth/csrf');
      assert.equal(csrf.status, 200);
      assert.equal(typeof csrf.data.csrfToken, 'string');
      const anonymous = await app.request('/api/mobile/auth/me');
      assert.equal(anonymous.status, 401);
      assert.match(anonymous.response.headers.get('content-type'), /application\/json/);
      const token = await app.login('tamu1@example.test');
      const mobile = await app.request('/api/mobile/auth/me', { token });
      assert.equal(mobile.status, 200);
      assert.equal(mobile.data.data.user.id_user, 'USR-900001');
      const admin = await app.adminLogin();
      assert.equal((await app.request('/dasbor', { cookie: admin })).status, 200);
    } finally { await app.close(); }
  });
}
