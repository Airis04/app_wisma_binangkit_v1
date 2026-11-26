import path from "node:path";
import { mkdir, writeFile, readFile, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import sharp from "sharp";

export const privateRoot = path.resolve(/* turbopackIgnore: true */ process.env.PRIVATE_STORAGE_DIR ?? path.join(process.cwd(), "private"));
const publicRoot = path.resolve(/* turbopackIgnore: true */ process.cwd(), "public");
if (privateRoot === publicRoot || privateRoot.startsWith(publicRoot + path.sep)) throw new Error("PRIVATE_STORAGE_DIR harus berada di luar public");
export function proofUrl(id: string) { return `/api/mobile/reservations/${encodeURIComponent(id)}/bukti-bayar`; }

export async function saveProof(file: File, id: string) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size === 0 || file.size > 5 * 1024 * 1024) throw new Error("Foto bukti harus JPG, PNG, atau WEBP, maksimal 5 MB");
  const directory = path.join(privateRoot, "payments");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  let buffer: Buffer;
  try {
    buffer = await sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 40000000 })
      .resize({ width: 1280, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
  } catch { throw new Error("Berkas bukti bukan gambar yang valid"); }
  const key = `${id}-${randomUUID()}.webp`;
  await writeFile(path.join(directory, key), buffer, { flag: "wx", mode: 0o600 });
  return `private:payments/${key}`;
}
function proofFile(key: string) {
  const name = key.startsWith("private:payments/") ? key.slice("private:payments/".length) : path.basename(key);
  if (!/^[A-Za-z0-9_-]+\.webp$/.test(name)) throw new Error("Berkas tidak ditemukan");
  return path.join(privateRoot, "payments", name);
}
// Bukti adalah data runtime pada volume privat, bukan aset untuk paket deployment.
export async function readProof(key: string) { return readFile(/* turbopackIgnore: true */ proofFile(key)); }
export async function removeProof(key: string | null) {
  if (!key?.startsWith("private:payments/")) return;
  await unlink(proofFile(key)).catch(() => undefined);
}
