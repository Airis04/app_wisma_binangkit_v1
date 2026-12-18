import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { isCurrentAdmin } from "@/lib/admin-access";
import { policySchemas, schedulePolicy, type PolicyKind } from "@/lib/stage2-policies";
import { cancellationPolicy } from "@/lib/refund-policy";
import { StageForm } from "@/components/stage-form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { removeLoyaltyRule, savePolicy } from "./actions";

const sections = { CANCELLATION: "Pembatalan dan refund", SCHEDULE: "Perubahan jadwal", LOYALTY: "Loyalitas dan kupon" } as const;
const when = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });
const descriptions: Record<PolicyKind, string> = {
  CANCELLATION: "Tetapkan kapan tamu dapat meminta pembatalan dan bagian tagihan yang dapat dikembalikan.",
  SCHEDULE: "Tentukan batas waktu dan jumlah perpindahan jadwal untuk unit yang sama.",
  LOYALTY: "Tentukan cara tamu memperoleh kupon dari masa inap yang sudah selesai.",
};

function policySummary(kind: PolicyKind, saved: unknown) {
  const result = policySchemas[kind].safeParse(saved);
  if (!result.success) return "Konfigurasi perlu diperbaiki.";
  const value = result.data;
  const status = value.enabled ? "Aktif" : "Nonaktif";
  if ("windowHours" in value) return `${status} · Check-in ${value.checkInWib} WIB · Mendadak < ${value.windowHours} jam, refund ${value.shortPercent}% · Lebih awal ${value.earlyPercent == null ? "ditutup" : `refund ${value.earlyPercent}%`}`;
  if ("maxChanges" in value) return `${status} · Check-in ${value.checkInWib} WIB · Batas ${value.minHours} jam · Maks. ${value.maxChanges} kali · Tarif turun: ${value.lowerPrice === "REVIEW" ? "tinjau admin" : "kembalikan selisih"}`;
  return `${status} · ${value.rules.map(rule => `setiap ${rule.stays} masa inap → kupon ${rule.percent}% (berlaku ${rule.validDays} hari)`).join("; ")}`;
}

const hint = "block text-sm leading-snug text-slate-600";

export default async function PoliciesPage() {
  if (!await isCurrentAdmin()) redirect("/login");
  const kinds = Object.keys(sections) as PolicyKind[];
  const [revisions, cancelPolicy, scheduleRule] = await Promise.all([
    Promise.all(kinds.map(kind => prisma.policyRevision.findMany({ where: { kind }, orderBy: { id: "desc" }, take: 15 }))),
    cancellationPolicy(prisma), schedulePolicy(prisma),
  ]);
  return <div className="space-y-5">
    <header>
      <h1 className="text-2xl font-bold sm:text-3xl">Kebijakan operasional</h1>
      <p className="mt-1 max-w-2xl text-sm text-slate-600">Isi aturan sesuai keputusan pemilik, lalu aktifkan jika siap digunakan tamu.</p>
    </header>
    <nav aria-label="Jenis kebijakan" className="flex flex-wrap gap-2">
      {kinds.map(kind => <a key={kind} href={`#${kind.toLowerCase()}`} className="inline-flex min-h-11 items-center rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-blue-950 hover:bg-blue-50">{sections[kind]}</a>)}
    </nav>
    {kinds.map((kind, i) => {
      const latest = revisions[i][0];
      const parsed = latest ? policySchemas[kind].safeParse(latest.settings) : null;
      const values = parsed?.success ? parsed.data : null;
      const fallback = !latest && (kind === "CANCELLATION" ? cancelPolicy.state === "active" : kind === "SCHEDULE" && !!scheduleRule);
      const state = latest ? !values ? "Konfigurasi perlu diperbaiki." : values.enabled ? "Aktif" : "Tersimpan sebagai nonaktif."
        : fallback ? "Aturan uji development aktif." : "Belum ada kebijakan tersimpan.";
      const cancel = values && "shortPercent" in values ? values : null;
      const schedule = values && "maxChanges" in values ? values : null;
      const loyalty = values && "rules" in values ? values : null;
      return <section key={kind} id={kind.toLowerCase()} className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">{sections[kind]}</h2>
            <p className="mt-1 text-sm text-slate-600">{descriptions[kind]}</p>
          </div>
          <span className={values?.enabled ? "rounded-md bg-emerald-100 px-2.5 py-1 text-sm font-medium text-emerald-900" : "rounded-md bg-slate-100 px-2.5 py-1 text-sm font-medium text-slate-700"}>{state}</span>
        </header>
        {kind !== "LOYALTY" && !values?.enabled && !fallback && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-950">
          Pengajuan tamu ditutup. Lengkapi kebijakan sesuai keputusan pemilik, centang aktivasi, lalu simpan.
        </p>}
        {kind === "LOYALTY" && loyalty && <div className="rounded-lg border border-slate-200 p-3 text-sm">
          <p className="font-medium">Aturan kupon yang tersimpan</p>
          <ul className="mt-2 space-y-1">
            {loyalty.rules.map(rule => <li key={rule.stays} className="flex flex-wrap items-center justify-between gap-2">
              <span>Setiap {rule.stays} masa inap → kupon {rule.percent}% · berlaku {rule.validDays} hari</span>
              {loyalty.rules.length > 1 && <form action={removeLoyaltyRule}><input type="hidden" name="stays" value={rule.stays} />
                <button type="submit" className="rounded border border-red-200 px-2 py-1 text-red-800 hover:bg-red-50">Hapus</button></form>}
            </li>)}
          </ul>
          <p className={`${hint} mt-2`}>Setiap simpan menambah satu aturan, atau memperbarui aturan dengan jumlah masa inap yang sama. Aturan lain tetap berlaku. Kotak aktivasi di bawah berlaku untuk semua aturan sekaligus.</p>
        </div>}
        <StageForm action={savePolicy.bind(null, kind)} label="Simpan kebijakan" className="grid items-start gap-4 sm:grid-cols-2 [&>button]:w-fit [&>label]:grid [&>label]:gap-1.5">
          {kind !== "LOYALTY" && <label className="text-sm font-medium">Jam check-in (WIB) <Input name="checkInWib" type="time" required defaultValue={cancel?.checkInWib ?? schedule?.checkInWib} /><span className={hint}>Jam kedatangan resmi penginapan. Sistem menghitung batas dari jam ini.</span></label>}
          {kind === "CANCELLATION" && <>
            <label className="text-sm">Jendela pembatalan mendadak (jam) <Input name="windowHours" type="number" required min={1} max={720} defaultValue={cancel?.windowHours} /><span className={hint}>Mendadak berarti sisa waktu kurang dari jumlah jam ini. Tepat pada batas berlaku aturan lebih awal.</span></label>
            <label className="text-sm">Refund mendadak (%) <Input name="shortPercent" type="number" required min={0} max={100} defaultValue={cancel?.shortPercent} /><span className={hint}>Gunakan 0–100% dari biaya menginap bersih yang sudah dibayar.</span></label>
            <label className="text-sm">Refund lebih awal, persen (opsional)
              <Input name="earlyPercent" type="number" min={0} max={100} defaultValue={cancel?.earlyPercent ?? undefined} />
              <span className="mt-1 block text-slate-600">Kosongkan untuk menutup pengajuan lebih awal. Isi 0 untuk menerima pengajuan lebih awal tanpa refund.</span>
            </label>
          </>}
          {kind === "SCHEDULE" && <>
            <label className="text-sm">Batas waktu sebelum check-in (jam) <Input name="minHours" type="number" required min={0} max={720} defaultValue={schedule?.minHours} /><span className={hint}>Pengajuan dan persetujuan harus selesai sebelum batas pada jadwal yang lebih awal. 0 berarti sebelum jam check-in.</span></label>
            <label className="text-sm">Maksimum perubahan per reservasi <Input name="maxChanges" type="number" required min={1} max={10} defaultValue={schedule?.maxChanges} /><span className={hint}>Hitung perpindahan yang berhasil diterapkan.</span></label>
            <label className="text-sm">Jika tarif jadwal baru lebih rendah
              <select name="lowerPrice" required defaultValue={schedule?.lowerPrice ?? ""} className="block w-full rounded border p-2">
                <option value="">Pilih kebijakan</option><option value="REVIEW">Tinjau admin</option><option value="REFUND_DIFFERENCE">Kembalikan selisih secara manual</option>
              </select>
              <span className={hint}>Tinjau admin jika pengembalian belum dijanjikan. Pilih kembalikan selisih jika penginapan akan mencatat pengembalian secara manual.</span>
            </label>
          </>}
          {kind === "LOYALTY" && <>
            <label className="text-sm">Masa inap selesai untuk memperoleh kupon <Input name="stays" type="number" required min={1} max={100} /><span className={hint}>Satu reservasi dihitung setelah check-out tercatat.</span></label>
            <label className="text-sm">Persentase kupon
              <select name="percent" required defaultValue="" className="block w-full rounded border p-2">
                <option value="">Pilih potongan</option>{[5,10,15,20].map(p => <option key={p} value={p}>{p}%</option>)}
              </select>
            </label>
            <label className="text-sm">Masa berlaku kupon (hari) <Input name="validDays" type="number" required min={1} max={365} /><span className={hint}>Dihitung sejak kupon diterbitkan.</span></label>
          </>}
          <div className="rounded-lg bg-blue-50 p-3 sm:col-span-2">
            <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm font-semibold text-blue-950"><input type="checkbox" name="enabled" defaultChecked={values?.enabled} /> Aktifkan kebijakan ini untuk tamu</label>
            <p className={hint}>Simpan dengan kotak kosong untuk mencatat kebijakan sebagai nonaktif.</p>
          </div>
          <label className="text-sm sm:col-span-2">Alasan keputusan <Textarea name="reason" required minLength={3} maxLength={500} rows={2} placeholder="Misalnya, menyesuaikan jam kedatangan resmi." /></label>
        </StageForm>
        <details><summary className="cursor-pointer text-sm font-medium">Riwayat keputusan terbaru</summary>
          {revisions[i].length === 0 && <p className="text-sm">Belum ada keputusan tersimpan.</p>}
          {revisions[i].map(row => <div key={row.id} className="mt-2 rounded border p-2 text-sm">
            <p>{when.format(row.created_at)} WIB · {row.admin_id}</p><p className="break-words">{row.reason}</p>
            <p className="mt-1 text-slate-600">{policySummary(kind, row.settings)}</p>
          </div>)}
        </details>
      </section>;
    })}
  </div>;
}
