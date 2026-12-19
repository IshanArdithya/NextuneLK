"use client";

import { useId, useState } from "react";
import { cn } from "@/lib/utils";

export interface Bar {
  label: string;
  /** Longer name for the readout and screen readers, e.g. "December 2026". */
  name: string;
  value: number;
}

function niceMax(max: number): number {
  if (max <= 0) return 1;
  const exp = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * exp * 4 >= max) ?? 10;
  return step * exp * 4;
}

function compact(v: number): string {
  if (v >= 1_000_000) return `${+(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1000) return `${+(v / 1000).toFixed(1)}K`;
  return String(Math.round(v));
}

/**
 * Columns from one baseline, with a readout above that follows the pointer or
 * keyboard focus and otherwise shows the latest column.
 */
export function BarChart({ data, format, height = 220, caption }: { data: Bar[]; format: (v: number) => string; height?: number; caption: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const id = useId();
  const max = niceMax(Math.max(...data.map((d) => d.value), 0));
  const ticks = [max, (max * 3) / 4, max / 2, max / 4];
  const shown = hover ?? data.length - 1;
  const current = data[shown];

  return (
    <figure className="m-0">
      <figcaption className="sr-only">{caption}</figcaption>
      <p aria-live="polite" className="flex items-baseline gap-2">
        <span className="text-2xl font-medium tabular-nums tracking-tight">{current ? format(current.value) : "—"}</span>
        <span className="text-[13px] text-muted-foreground">{current?.name}</span>
      </p>
      <div className="relative mt-4 flex" style={{ height }} onMouseLeave={() => setHover(null)}>
        <div aria-hidden className="pointer-events-none absolute inset-0 flex flex-col justify-between">
          {ticks.map((t) => (
            <div key={t} className="flex items-start gap-2 border-t border-border/70">
              <span className="-mt-px pt-0.5 font-mono text-[10.5px] text-muted-foreground">{compact(t)}</span>
            </div>
          ))}
          <div />
        </div>
        <div className="relative z-10 ml-9 flex flex-1 items-end gap-[2px] border-b border-border">
          {data.map((d, i) => (
            <button
              key={d.label + i}
              type="button"
              aria-label={`${d.name}: ${format(d.value)}`}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              className="group flex h-full flex-1 items-end justify-center rounded-sm outline-none focus-visible:bg-muted"
            >
              <span
                className={cn("w-full max-w-6 rounded-t-[4px] transition-colors", i === shown ? "bg-chart-1" : "bg-chart-2 group-hover:bg-chart-1/70")}
                style={{ height: `${Math.max(d.value > 0 ? 1.5 : 0, (d.value / max) * 100)}%` }}
              />
            </button>
          ))}
        </div>
      </div>
      <div aria-hidden className="ml-9 mt-1.5 flex gap-[2px]">
        {data.map((d, i) => (
          <span key={d.label + i} className={cn("flex-1 text-center text-[11px]", i === shown ? "font-medium text-foreground" : "text-muted-foreground")}>
            {d.label}
          </span>
        ))}
      </div>
      <table id={id} className="sr-only">
        <caption>{caption}</caption>
        <tbody>
          {data.map((d, i) => (
            <tr key={d.label + i}>
              <th scope="row">{d.name}</th>
              <td>{format(d.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
