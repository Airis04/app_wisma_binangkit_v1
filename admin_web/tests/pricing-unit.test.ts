import { test } from "node:test";
import assert from "node:assert/strict";
import type { Prisma } from "@prisma/client";
import { calculateUnitPrice, PricingError } from "../lib/pricing";

test("366 malam dihitung dengan satu pengambilan aturan, bukan satu query per malam", async () => {
  let queries = 0;
  const db = { unitRate: { findMany: async () => { queries++; return []; } } } as unknown as Prisma.TransactionClient;
  const price = await calculateUnitPrice(db, { id_unit: "UNT-000001", harga_per_malam: 100000 }, new Date("2032-01-01T00:00:00Z"), new Date("2033-01-01T00:00:00Z"));
  assert.equal(queries, 1); assert.equal(price.jumlah_malam, 366); assert.equal(price.total_tagihan, 36600000);
  assert.equal(price.rincian_malam[59].tanggal, "2032-02-29");
  assert.equal(price.rincian_malam.at(-1)?.tanggal, "2032-12-31");
});

test("Total yang melampaui INTEGER PostgreSQL ditolak sebelum alokasi", async () => {
  const db = { unitRate: { findMany: async () => [] } } as unknown as Prisma.TransactionClient;
  await assert.rejects(calculateUnitPrice(db, { id_unit: "UNT-000001", harga_per_malam: 2147483647 }, new Date("2030-06-10T00:00:00Z"), new Date("2030-06-12T00:00:00Z")), PricingError);
});
