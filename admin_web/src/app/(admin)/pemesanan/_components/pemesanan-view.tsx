"use client";

import { useState } from "react";
import PanelFilterUnit, { type UnitOption } from "./panel-filter-unit";
import KalenderPemesanan, { type ReservasiEvent } from "./kalender-pemesanan";

type Props = {
  units: UnitOption[];
  events: ReservasiEvent[];
};

export default function PemesananView({ units, events }: Props) {
  const [selected, setSelected] = useState<string[]>(units.map((u) => u.id_unit));

  return (
    <div className="min-w-0 space-y-3">
      <details className="rounded-xl border border-slate-200 bg-white p-3">
        <summary className="cursor-pointer px-1 py-2 text-sm font-semibold text-blue-950">Filter unit kalender · {selected.length} dipilih</summary>
        <div className="mt-2">
          <PanelFilterUnit units={units} selected={selected} onChange={setSelected} />
        </div>
      </details>
      <div className="min-w-0"><KalenderPemesanan events={events} selectedUnitIds={selected} /></div>
    </div>
  );
}
