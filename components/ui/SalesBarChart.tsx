// components/ui/SalesBarChart.tsx
"use client";

import { useState } from "react";
import { formatRupiah } from "@/utils/currency";

export interface SalesBarPoint {
  date: string;
  label: string;
  total: number;
  count: number;
  isToday?: boolean;
}

interface SalesBarChartProps {
  title: string;
  data: SalesBarPoint[];
  heightClass?: string;
}

export default function SalesBarChart({
  title,
  data,
  heightClass = "h-36",
}: SalesBarChartProps) {
  const [selectedIdx, setSelectedIdx] = useState<number>(Math.max(0, data.length - 1));
  const maxVal = Math.max(1, ...data.map((d) => d.total));
  const active = data[selectedIdx] ?? data[data.length - 1];

  return (
    <section className="panel flex flex-col p-4" aria-label={title}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-[15px] font-bold text-ink">{title}</h2>
        {active && (
          <div className="text-right">
            <span className="text-[11px] font-semibold text-mut">{active.label} · {active.count} struk · </span>
            <span className="money text-[12.5px] font-bold text-ink">{formatRupiah(active.total)}</span>
          </div>
        )}
      </div>

      {data.length === 0 ? (
        <div className="flex h-32 items-center justify-center text-[12.5px] text-mut">
          Belum ada data penjualan pada periode ini.
        </div>
      ) : (
        <>
          <div className={`mt-3 flex ${heightClass} items-end gap-1.5`} role="img" aria-label={title}>
            {data.map((point, idx) => {
              const pct = point.total === 0 ? 6 : Math.max(10, Math.round((point.total / maxVal) * 100));
              const isSelected = idx === selectedIdx;
              const barClass = point.isToday ? "today" : isSelected ? "lime" : "";
              return (
                <button
                  key={point.date}
                  type="button"
                  onClick={() => setSelectedIdx(idx)}
                  aria-label={`${point.label}: ${formatRupiah(point.total)} (${point.count} struk)`}
                  className="group flex h-full flex-1 flex-col items-center justify-end gap-1 focus-visible:outline-2"
                >
                  <div
                    className={`bar ${barClass}`}
                    style={{ height: `${pct}%` }}
                  />
                  <span className={`text-[10px] font-semibold ${isSelected ? "text-ink" : "text-mut"}`}>
                    {point.label.split(" ")[0]}
                  </span>
                </button>
              );
            })}
          </div>

          <details className="mt-3 border-t border-line pt-2.5 text-[12px]">
            <summary className="font-semibold text-mut hover:text-ink">
              Lihat rincian angka harian
            </summary>
            <div className="mt-2 max-h-44 overflow-y-auto rounded-xl border border-line">
              <table className="w-full text-left text-[12px]">
                <thead className="bg-ice text-[11px] text-mut">
                  <tr>
                    <th className="px-3 py-1.5 font-semibold">Tanggal</th>
                    <th className="px-3 py-1.5 text-right font-semibold">Struk</th>
                    <th className="px-3 py-1.5 text-right font-semibold">Omzet</th>
                  </tr>
                </thead>
                <tbody>
                  {data.map((d) => (
                    <tr key={d.date} className="border-t border-line">
                      <td className="px-3 py-1.5 font-medium text-ink">{d.label}</td>
                      <td className="money px-3 py-1.5 text-right text-mut">{d.count}</td>
                      <td className="money px-3 py-1.5 text-right font-bold text-ink">{formatRupiah(d.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
