import prisma from "./prisma";
import { lockUnit, ReservationError } from "./reservation-service";
import { unitRateSchema } from "./rate-schema";
import { parseDateOnly } from "./reservation-dates";

export async function saveUnitRate(input: unknown) {
  const parsed = unitRateSchema.safeParse(input);
  if (!parsed.success) throw new ReservationError(parsed.error.issues[0]?.message ?? "Tarif tidak valid", 400);
  const data = parsed.data;
  return prisma.$transaction(async (tx) => {
    // Lock yang sama dengan alokasi memastikan perubahan tarif tidak menyelinap
    // di antara pemeriksaan harga dan penyimpanan snapshot reservasi.
    await lockUnit(tx, data.id_unit);
    if (!await tx.unit.findUnique({ where: { id_unit: data.id_unit } })) throw new ReservationError("Unit tidak ditemukan", 404);
    if (data.id_tarif && !await tx.unitRate.findFirst({ where: { id_tarif: data.id_tarif, id_unit: data.id_unit } })) throw new ReservationError("Tarif tidak ditemukan", 404);
    const start = parseDateOnly(data.tgl_mulai)!;
    const end = parseDateOnly(data.tgl_selesai)!;
    if (data.aktif && await tx.unitRate.findFirst({ where: {
      id_unit: data.id_unit, aktif: true, prioritas: data.prioritas,
      ...(data.id_tarif ? { id_tarif: { not: data.id_tarif } } : {}),
      tgl_mulai: { lte: end }, tgl_selesai: { gte: start },
    } })) throw new ReservationError("Aturan aktif dengan prioritas sama bertabrakan pada periode ini. Ubah periode atau prioritas.");
    const payload = { id_unit: data.id_unit, nama_tarif: data.nama_tarif, tgl_mulai: start, tgl_selesai: end, harga_per_malam: data.harga_per_malam, prioritas: data.prioritas, aktif: data.aktif };
    return data.id_tarif
      ? tx.unitRate.update({ where: { id_tarif: data.id_tarif }, data: payload })
      : tx.unitRate.create({ data: payload });
  }, { isolationLevel: "ReadCommitted", maxWait: 15000, timeout: 15000 });
}

export async function deleteUnitRate(idUnit: string, id: string) {
  if (!unitRateSchema.shape.id_tarif.unwrap().safeParse(id).success || typeof idUnit !== "string" || !idUnit || idUnit.length > 10) throw new ReservationError("Tarif tidak valid", 400);
  return prisma.$transaction(async (tx) => {
    await lockUnit(tx, idUnit);
    const result = await tx.unitRate.deleteMany({ where: { id_unit: idUnit, id_tarif: id } });
    if (!result.count) throw new ReservationError("Tarif tidak ditemukan", 404);
  });
}
