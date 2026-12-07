import type { LucideIcon } from "lucide-react";
import { formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";

type Props = {
  label: string;
  value: number;
  valueFormat?: "currency" | "count";
  description?: string;
  icon: LucideIcon;
  tone: keyof typeof tones;
};

const tones = {
  income: { edge: "border-l-emerald-600", icon: "bg-emerald-100 text-emerald-900" },
  expense: { edge: "border-l-red-600", icon: "bg-red-100 text-red-900" },
  refund: { edge: "border-l-amber-500", icon: "bg-amber-100 text-amber-900" },
  net: { edge: "border-l-violet-600", icon: "bg-violet-100 text-violet-900" },
  info: { edge: "border-l-slate-500", icon: "bg-slate-100 text-slate-700" },
};

export default function FinancialSummaryCard({
  label,
  value,
  valueFormat = "currency",
  description,
  icon: Icon,
  tone,
}: Props) {
  const style = tones[tone];
  return (
    <div className={cn(
      "min-w-0 rounded-xl border border-l-4 border-slate-200 bg-white p-4 text-slate-950 sm:p-5",
      style.edge,
    )}>
      <dt className="flex flex-col items-start gap-2.5 text-sm font-semibold xl:flex-row xl:items-center">
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", style.icon)}>
          <Icon className="size-4" aria-hidden />
        </span>
        {label}
      </dt>
      <dd className="mt-3">
        <span className="block text-xl leading-tight font-bold tabular-nums [overflow-wrap:anywhere] sm:text-2xl">
          {valueFormat === "currency" ? formatRupiah(value) : value.toLocaleString("id-ID")}
        </span>
        {description && <span className="mt-2 block text-sm leading-snug text-slate-600">{description}</span>}
      </dd>
    </div>
  );
}
