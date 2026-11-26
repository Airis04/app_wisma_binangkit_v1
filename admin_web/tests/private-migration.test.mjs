import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, access } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

test('Migrasi bukti lama dapat diulang dan mempertahankan byte berkas', async () => {
  const base = path.resolve('../.tmp');
  await mkdir(base, { recursive: true });
  const directory = await mkdtemp(path.join(base, 'proof-migration-'));
  const source = path.join(directory, 'public/uploads/payments');
  await mkdir(source, { recursive: true });
  const fixture = Buffer.from('legacy-proof-fixture');
  await writeFile(path.join(source, 'RES-000001-old.webp'), fixture);
  const script = path.resolve('scripts/migrate-private-proofs.mjs');
  const env = { ...process.env, PRIVATE_STORAGE_DIR: path.join(directory, 'private') };
  for (let i = 0; i < 2; i++) {
    const result = spawnSync(process.execPath, [script], { cwd: directory, env, windowsHide: true, encoding: 'utf8', timeout: 15000 });
    assert.equal(result.status, 0);
  }
  assert.deepEqual(await readFile(path.join(directory, 'private/payments/RES-000001-old.webp')), fixture);
  await assert.rejects(access(path.join(source, 'RES-000001-old.webp')));
});
