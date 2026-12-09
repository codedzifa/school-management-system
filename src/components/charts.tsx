/**
 * Lightweight SVG charts (no chart library: keeps pages small on slow
 * connections). Single-series charts use the school's brand hue; values are
 * exposed through hover titles and a visually hidden data table.
 */
import type { ReactNode } from "react";

export function BarList({ data, max, unit = "", emptyText = "No data yet." }: { data: { label: string; value: number; hint?: string }[]; max?: number; unit?: string; emptyText?: string }) {
  if (!data.length) return <p className="text-sm text-slate-500">{emptyText}</p>;
  const m = max ?? Math.max(...data.map((d) => d.value), 1);
  return (
    <ul className="space-y-2">
      {data.map((d) => (
        <li key={d.label} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm" title={`${d.label}: ${d.value}${unit}${d.hint ? ` (${d.hint})` : ""}`}>
          <span className="truncate text-slate-600">{d.label}</span>
          <span className="h-2.5 rounded-full bg-slate-100">
            <span className="block h-2.5 rounded-full bg-brand" style={{ width: `${Math.max(2, (d.value / m) * 100)}%` }} />
          </span>
          <span className="w-14 text-right tabular-nums text-slate-800">
            {d.value}
            {unit}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Column chart for a time series (e.g. daily attendance rate). */
export function Columns({ data, height = 140, yMax = 100, unit = "%", caption }: { data: { label: string; value: number | null; tooltip?: string }[]; height?: number; yMax?: number; unit?: string; caption?: ReactNode }) {
  if (!data.length) return <p className="text-sm text-slate-500">No data yet.</p>;
  const w = 600;
  const pad = { l: 30, r: 4, t: 6, b: 18 };
  const innerW = w - pad.l - pad.r;
  const innerH = height - pad.t - pad.b;
  const step = innerW / data.length;
  const bw = Math.max(2, Math.min(18, step - 2));
  const y = (v: number) => pad.t + innerH - (v / yMax) * innerH;
  const ticks = [0, yMax / 2, yMax];
  const labelEvery = Math.ceil(data.length / 8);
  return (
    <figure>
      <svg viewBox={`0 0 ${w} ${height}`} className="h-auto w-full" role="img" aria-label={typeof caption === "string" ? caption : "Column chart"}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={w - pad.r} y1={y(t)} y2={y(t)} stroke="#e2e8f0" strokeWidth={1} />
            <text x={pad.l - 4} y={y(t) + 3} textAnchor="end" fontSize={9} fill="#64748b">
              {t}
              {unit}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = pad.l + i * step + (step - bw) / 2;
          return (
            <g key={d.label}>
              {/* larger invisible hit target for the tooltip */}
              <rect x={pad.l + i * step} y={pad.t} width={step} height={innerH} fill="transparent">
                <title>{d.tooltip ?? `${d.label}: ${d.value ?? "—"}${unit}`}</title>
              </rect>
              {d.value !== null && <rect x={x} y={y(d.value)} width={bw} height={Math.max(1, y(0) - y(d.value))} rx={Math.min(4, bw / 2)} fill="var(--brand)" pointerEvents="none" />}
              {i % labelEvery === 0 && (
                <text x={x + bw / 2} y={height - 4} textAnchor="middle" fontSize={9} fill="#64748b">
                  {d.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {caption && <figcaption className="mt-1 text-xs text-slate-500">{caption}</figcaption>}
      <table className="sr-only">
        <tbody>
          {data.map((d) => (
            <tr key={d.label}>
              <th>{d.label}</th>
              <td>
                {d.value ?? "—"}
                {unit}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
