import { z } from "zod";
import { parseDateOnly } from "./reservation-dates";

export const unitRateSchema = z.object({
  id_tarif: z.uuid().optional(),
  id_unit: z.string().trim().min(1).max(10),
  nama_tarif: z.string().trim().min(1, "Nama tarif wajib diisi").max(60),
  tgl_mulai: z.string().refine((value) => !!parseDateOnly(value), "Tanggal awal tidak valid"),
  tgl_selesai: z.string().refine((value) => !!parseDateOnly(value), "Tanggal akhir tidak valid"),
  harga_per_malam: z.number().int().min(1, "Tarif harus lebih dari 0").max(2147483647, "Tarif terlalu besar"),
  prioritas: z.number().int().min(1).max(1000),
  aktif: z.boolean(),
}).refine((data) => data.tgl_selesai >= data.tgl_mulai, { path: ["tgl_selesai"], message: "Tanggal akhir tidak boleh sebelum tanggal awal" });

export type UnitRateInput = z.infer<typeof unitRateSchema>;
