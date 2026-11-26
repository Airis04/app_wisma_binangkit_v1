import { readdir, mkdir, readFile, copyFile, unlink } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { config } from 'dotenv';
config({ quiet: true });
const source = path.resolve('public/uploads/payments');
const root = path.resolve(process.env.PRIVATE_STORAGE_DIR ?? 'private');
const publicRoot = path.resolve('public');
if (root === publicRoot || root.startsWith(publicRoot + path.sep)) throw new Error('Penyimpanan privat tidak boleh di dalam public');
const target = path.join(root, 'payments');
await mkdir(target, { recursive: true, mode: 0o700 });
const files = await readdir(source, { withFileTypes: true }).catch((e) => { if (e.code === 'ENOENT') return []; throw e; });
let count = 0;
for (const file of files) {
  if (!file.isFile()) throw new Error('Direktori bukti mengandung entri yang tidak didukung');
  const from = path.join(source, file.name);
  const to = path.join(target, file.name);
  try { await copyFile(from, to, 1); } catch (e) { if (e.code !== 'EEXIST') throw e; }
  const digest = (b) => createHash('sha256').update(b).digest('hex');
  if (digest(await readFile(from)) !== digest(await readFile(to))) throw new Error('Verifikasi salinan bukti gagal; berkas asal dipertahankan');
  await unlink(from);
  count++;
}
console.log(`Migrasi privat selesai: ${count} berkas diverifikasi; referensi database lama tetap didukung.`);
