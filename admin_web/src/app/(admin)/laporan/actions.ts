"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { currentAdminId } from "@/lib/admin-access";
import { readReportFilter } from "@/lib/stage2-reports";
import type { StageResult } from "@/components/stage-form";

export async function requestExport(_state: StageResult, form: FormData): Promise<StageResult> {
  const admin = await currentAdminId();
  if (!admin) return { ok: false, message: "Masuk sebagai admin." };
  const format = z.enum(["PDF", "XLSX"]).safeParse(form.get("format"));
  const id = z.uuid().safeParse(form.get("id"));
  const period = readReportFilter({ dari: form.get("dari"), sampai: form.get("sampai"), unit: form.get("unit") || undefined });
  if (!period || !format.success || !id.success) return { ok: false, message: "Periode, unit, atau format laporan tidak valid." };
  try {
    await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`stage2-exports:${admin}`}))::text`;
      const existing = await tx.reportExport.findUnique({ where: { id: id.data } });
      if (existing) {
        if (existing.admin_id !== admin || existing.format !== format.data) throw new Error();
        const saved = readReportFilter(existing.filter);
        if (!saved || saved.filter.dari !== period.filter.dari || saved.filter.sampai !== period.filter.sampai || saved.filter.unit !== period.filter.unit) throw new Error();
        return;
      }
      if (await tx.reportExport.count({ where: { admin_id: admin, status: "QUEUED" } }) >= 5) throw new Error();
      await tx.reportExport.create({ data: { id: id.data, admin_id: admin, format: format.data, filter: period.filter } });
      await tx.outboxJob.create({ data: { kind: "REPORT", payload: { exportId: id.data } } });
    });
    revalidatePath("/laporan");
    return { ok: true, message: "Ekspor masuk antrean. Status diperbarui otomatis; tombol unduh muncul setelah selesai." };
  } catch {
    return { ok: false, message: "Ekspor belum dapat dijadwalkan. Periksa antrean dan coba lagi." };
  }
}
