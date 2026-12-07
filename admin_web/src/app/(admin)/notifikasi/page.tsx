import Link from "next/link";
import { redirect } from "next/navigation";
import { currentAdminId } from "@/lib/admin-access";
import { noticeInbox } from "@/lib/notices";
import { Button } from "@/components/ui/button";
import { ActivityAvatar } from "@/components/activity-avatar";
import { readAdminNotice } from "./actions";

const wib = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });
export default async function NoticesPage({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  const admin = await currentAdminId();
  if (!admin) redirect("/login");
  const { before } = await searchParams;
  const { rows, unread } = await noticeInbox(admin, /^\d{1,18}$/.test(before ?? "") ? BigInt(before!) : undefined);
  return <div className="mx-auto max-w-5xl space-y-4">
    <header className="flex flex-wrap items-baseline justify-between gap-2">
      <h1 className="text-2xl font-bold sm:text-3xl">Notifikasi admin</h1>
      <p className="rounded-md bg-blue-100 px-2.5 py-1 text-sm font-semibold text-blue-950">{unread} belum dibaca</p>
    </header>
    <section aria-label="Aktivitas terbaru" className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
      {rows.length === 0 && <p className="p-5 text-slate-600">Aktivitas baru dari tamu dan sistem akan muncul di sini.</p>}
      {rows.map(row => <article key={row.id} className={`flex flex-wrap items-start gap-3 p-4 sm:flex-nowrap ${row.read_at ? "" : "bg-blue-50/65"}`}>
        <ActivityAvatar name={row.sender.name} image={row.sender.avatar} system={row.sender.kind === "SYSTEM"} />
        <div className="min-w-0 flex-[1_1_12rem]">
          <p className="text-sm font-medium break-words text-slate-700">{row.sender.kind === "SELF" ? "Anda" : row.sender.name}
            {row.sender.kind === "ADMIN" ? " · Pengelola" : row.sender.kind === "GUEST" ? " · Tamu" : ""}</p>
          <h2 className="mt-0.5 font-semibold break-words text-slate-950">{row.title}</h2>
          <p className="mt-1 text-sm text-slate-600">{row.reservation_id && `${row.reservation_id} · `}{wib.format(row.created_at)} WIB</p>
          {!row.read_at && <span className="mt-1.5 inline-block text-xs font-semibold text-blue-900">Belum dibaca</span>}
        </div>
        <div className="ml-[3.25rem] flex flex-wrap gap-1 sm:ml-0">
          {row.admin_path && <Button variant="outline" asChild className="min-h-10"><Link href={row.admin_path}>{row.admin_path.startsWith("/aduan") ? "Buka percakapan" : "Lihat aktivitas"}</Link></Button>}
          {!row.read_at && <form action={readAdminNotice}><input type="hidden" name="id" value={row.id} /><Button variant="ghost" className="min-h-10" type="submit">Tandai dibaca</Button></form>}
        </div>
      </article>)}
    </section>
    {rows.length === 50 && <Button variant="outline" asChild><Link href={`?before=${rows.at(-1)!.id}`}>Notifikasi sebelumnya</Link></Button>}
  </div>;
}
