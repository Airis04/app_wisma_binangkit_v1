import { ArrowUpRight, CalendarDays, CalendarRange, CreditCard, DoorOpen, Landmark, RotateCcw } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

const workflows = {
  reservations: [
    { href: "/pemesanan", title: "Kalender", description: "Lihat tanggal terisi, ditahan, atau diblokir.", icon: CalendarDays },
    { href: "/pemesanan/operasional", title: "Operasional menginap", description: "Catat kedatangan, kepulangan, pesanan luar, dan blok unit.", icon: DoorOpen },
    { href: "/pemesanan/perubahan-jadwal", title: "Perubahan jadwal", description: "Tinjau permintaan pindah tanggal dan selisih tarif.", icon: CalendarRange },
  ],
  payments: [
    { href: "/pembayaran/transaksi", title: "Transaksi pembayaran", description: "Cek status pembayaran dan transaksi yang perlu diperiksa.", icon: CreditCard },
    { href: "/pembayaran/pembatalan", title: "Pembatalan dan refund", description: "Putuskan pengajuan dan catat pengembalian dana.", icon: RotateCcw },
    { href: "/pembayaran", title: "Rekening transfer", description: "Atur rekening dan instruksi transfer untuk tamu.", icon: Landmark },
  ],
};

export function AdminFlowNav({ group, current }: { group: keyof typeof workflows; current: string }) {
  return <nav aria-label={group === "payments" ? "Alur pembayaran" : "Alur pemesanan"} className="grid gap-2 md:grid-cols-3">
    {workflows[group].map(({ href, title, description, icon: Icon }) => {
      const active = href === current;
      return <Link key={href} href={href} aria-current={active ? "page" : undefined}
        className={cn("group flex min-w-0 items-start gap-3 rounded-xl border p-3 transition-colors focus-visible:outline-2 focus-visible:outline-blue-800",
          active ? "hidden border-blue-300 bg-blue-50 text-blue-950 md:flex" : "border-slate-200 bg-white hover:border-blue-300 hover:bg-slate-50")}>
        <Icon className="mt-0.5 size-5 shrink-0 text-blue-900" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{title}</span>
          <span className="mt-0.5 block text-sm leading-snug text-slate-600">{description}</span>
        </span>
        {!active && <ArrowUpRight className="size-4 shrink-0 text-slate-500 group-hover:text-blue-900" aria-hidden />}
      </Link>;
    })}
  </nav>;
}
