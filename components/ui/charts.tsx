"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { categoryIcons, type Category } from "@/lib/categories";
import { formatMoney } from "@/lib/money";

// Chart rules (from the data-visualisation method): one hue for one series
// (chart-1), 2px lines, 4px rounded data ends on the baseline, 2px gaps,
// recessive grid and axes, labels in text inks, a tap/hover layer and a table view.

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(320);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

function compact(minor: number) {
  const r = minor / 100;
  if (r >= 1e5) return `₹${(r / 1e5).toFixed(r >= 1e6 ? 0 : 1).replace(/\.0$/, "")}L`;
  if (r >= 1e3) return `₹${(r / 1e3).toFixed(r >= 1e4 ? 0 : 1).replace(/\.0$/, "")}k`;
  return `₹${Math.round(r)}`;
}

function TableToggle({ children, caption }: { children: ReactNode; caption: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="text-sm font-semibold text-accent-text">
        {open ? "Hide table" : "Show as table"}
      </button>
      {open && (
        <div className="mt-2 max-h-56 overflow-auto rounded-md border border-border">
          <table className="w-full text-sm">
            <caption className="sr-only">{caption}</caption>
            {children}
          </table>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------ Daily spending line */

export function DailyLine({ cumulative, usual, daysInMonth, monthLabel, empty }: {
  /** cumulative spend per day so far (index 0 = day 1), up to today */
  cumulative: number[];
  /** usual cumulative spend for each day of the month (average of previous months) */
  usual: number[];
  daysInMonth: number;
  monthLabel: string;
  empty?: boolean;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const h = 150;
  const pad = { l: 4, r: 44, t: 12, b: 22 };
  const max = Math.max(...usual, ...cumulative, 1) * 1.08;
  const x = (i: number) => pad.l + (i / (daysInMonth - 1)) * (w - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v / max) * (h - pad.t - pad.b);
  const line = (vals: number[]) => vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const [sel, setSel] = useState<number | null>(null);
  const today = cumulative.length - 1;
  const hasUsual = usual.length > 1;

  const pick = (clientX: number, rect: DOMRect) => {
    const i = Math.round(((clientX - rect.left - pad.l) / (w - pad.l - pad.r)) * (daysInMonth - 1));
    setSel(Math.max(0, Math.min(today, i)));
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowLeft") setSel((s) => Math.max(0, (s ?? today) - 1));
    else if (e.key === "ArrowRight") setSel((s) => Math.min(today, (s ?? today) + 1));
    else if (e.key === "Escape") setSel(null);
    else return;
    e.preventDefault();
  };
  const diff = (cumulative[today] ?? 0) - (usual[today] ?? 0);
  const summary = empty
    ? "Nothing logged yet this month"
    : !hasUsual
      ? `${formatMoney(cumulative[today] ?? 0)} so far. Your usual month shows up after your first full month.`
      : `${formatMoney(Math.round(Math.abs(diff) / 100) * 100)} ${diff <= 0 ? "under" : "over"} usual so far`;

  return (
    <figure className="m-0">
      <figcaption className="mb-2 text-sm text-muted">{summary}</figcaption>
      <div ref={ref} className="relative">
        <svg
          width={w}
          height={h}
          role="img"
          aria-label={`Spending in ${monthLabel} so far against your usual month. ${summary}. Use left and right arrows to read each day.`}
          tabIndex={0}
          onKeyDown={onKey}
          onPointerMove={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
          onPointerDown={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
          onPointerLeave={(e) => e.pointerType === "mouse" && setSel(null)}
          className="touch-pan-y overflow-visible rounded-sm"
        >
          {[0.5, 1].map((f) => (
            <line key={f} x1={pad.l} x2={w - pad.r} y1={y(max * f / 1.08)} y2={y(max * f / 1.08)} stroke="var(--chart-grid)" strokeWidth={1} />
          ))}
          <line x1={pad.l} x2={w - pad.r} y1={y(0)} y2={y(0)} stroke="var(--chart-axis)" strokeWidth={1} />
          {/* usual: a reference, not a series */}
          {hasUsual && (
            <>
              <path d={`${line(usual)}L${x(usual.length - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill="var(--chart-usual)" opacity={0.55} />
              <path d={line(usual)} fill="none" stroke="var(--border-input)" strokeWidth={1.5} strokeDasharray="3 3" />
              <text x={w - pad.r + 6} y={y(usual[usual.length - 1]) + 4} fontSize={12} fill="var(--chart-ink)">Usual</text>
            </>
          )}
          {!empty && (
            <>
              <path d={line(cumulative)} fill="none" stroke="var(--chart-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              <circle cx={x(today)} cy={y(cumulative[today])} r={4.5} fill="var(--chart-1)" stroke="var(--surface)" strokeWidth={2} />
            </>
          )}
          <text x={pad.l} y={h - 4} fontSize={12} fill="var(--chart-ink)">1</text>
          {today > 2 && today < daysInMonth - 3 && (
            <text x={x(today)} y={h - 4} fontSize={12} fill="var(--chart-ink)" textAnchor="middle">Today</text>
          )}
          <text x={w - pad.r} y={h - 4} fontSize={12} fill="var(--chart-ink)" textAnchor="end">{daysInMonth}</text>
          {sel !== null && !empty && (
            <g>
              <line x1={x(sel)} x2={x(sel)} y1={pad.t} y2={y(0)} stroke="var(--text-muted)" strokeWidth={1} />
              <circle cx={x(sel)} cy={y(cumulative[sel])} r={4.5} fill="var(--chart-1)" stroke="var(--surface)" strokeWidth={2} />
            </g>
          )}
        </svg>
        {sel !== null && !empty && (
          <div
            role="status"
            className="pointer-events-none absolute top-0 z-10 rounded-md bg-inverse px-2.5 py-1.5 text-xs text-on-inverse shadow-pop"
            style={{ left: Math.min(Math.max(x(sel) - 70, 0), w - 150) }}
          >
            <span className="block font-semibold">{sel + 1} {monthLabel.split(" ")[0]} · {formatMoney(cumulative[sel])} so far</span>
            {hasUsual && <span className="block opacity-80">Usual by then {formatMoney(usual[sel])}</span>}
          </div>
        )}
      </div>
      <TableToggle caption={`Spending by day, ${monthLabel}`}>
        <thead className="sticky top-0 bg-surface-2 text-left">
          <tr><th className="px-3 py-1.5 font-semibold">Day</th><th className="px-3 py-1.5 text-right font-semibold">So far</th><th className="px-3 py-1.5 text-right font-semibold">Usual</th></tr>
        </thead>
        <tbody className="tabular">
          {cumulative.map((v, i) => (
            <tr key={i} className="border-t border-border"><td className="px-3 py-1">{i + 1}</td><td className="px-3 py-1 text-right">{formatMoney(v)}</td><td className="px-3 py-1 text-right text-muted">{usual[i] != null ? formatMoney(usual[i]) : "—"}</td></tr>
          ))}
        </tbody>
      </TableToggle>
    </figure>
  );
}

/* ------------------------------------------------------------ Monthly bars */

export function MonthlyBars({ months, initial }: { months: { label: string; long: string; minor: number | null }[]; initial?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const h = 160;
  const pad = { t: 26, b: 22 };
  const gap = 2;
  const n = months.length;
  const bw = Math.max(0, (w - gap * (n - 1)) / n);
  const max = Math.max(...months.map((m) => m.minor ?? 0), 1);
  const [sel, setSel] = useState<number | null>(initial ?? null);
  const barRefs = useRef<(SVGGElement | null)[]>([]);

  const bar = (i: number, v: number) => {
    const x = i * (bw + gap);
    const top = pad.t + (1 - v / max) * (h - pad.t - pad.b);
    const base = h - pad.b;
    const r = Math.min(4, bw / 2, base - top);
    return `M${x},${base}V${top + r}Q${x},${top} ${x + r},${top}H${x + bw - r}Q${x + bw},${top} ${x + bw},${top + r}V${base}Z`;
  };
  const move = (i: number) => {
    setSel(i);
    barRefs.current[i]?.focus();
  };

  return (
    <figure className="m-0">
      <div ref={ref}>
        <svg width={w} height={h} role="group" aria-label="Spending by month" className="overflow-visible">
          <line x1={0} x2={w} y1={h - pad.b} y2={h - pad.b} stroke="var(--chart-axis)" strokeWidth={1} />
          {months.map((m, i) => {
            const selected = sel === i;
            const dim = sel !== null && !selected;
            return (
              <g
                key={m.long}
                ref={(el) => { barRefs.current[i] = el; }}
                role="button"
                tabIndex={sel === i || (sel === null && i === n - 1) ? 0 : -1}
                aria-pressed={selected}
                aria-label={`${m.long}, ${m.minor === null ? "no spending" : formatMoney(m.minor)}`}
                onClick={() => setSel(selected ? null : i)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowLeft" && i > 0) { e.preventDefault(); move(i - 1); }
                  if (e.key === "ArrowRight" && i < n - 1) { e.preventDefault(); move(i + 1); }
                  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSel(selected ? null : i); }
                }}
                className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-[var(--accent)]"
              >
                {/* hit area: the full column, bigger than the bar */}
                <rect x={i * (bw + gap)} y={0} width={bw} height={h} fill="transparent" strokeWidth={2} rx={4} />
                {m.minor !== null && m.minor > 0 && (
                  <path d={bar(i, m.minor)} fill="var(--chart-1)" opacity={dim ? 0.35 : 1} />
                )}
                <text x={i * (bw + gap) + bw / 2} y={h - 6} fontSize={11} textAnchor="middle" fill={selected ? "var(--text)" : "var(--chart-ink)"} fontWeight={selected ? 600 : 400}>
                  {m.label}
                </text>
                {selected && m.minor !== null && (
                  <text x={Math.min(Math.max(i * (bw + gap) + bw / 2, 24), w - 24)} y={pad.t + (1 - m.minor / max) * (h - pad.t - pad.b) - 8} fontSize={12} fontWeight={600} textAnchor="middle" fill="var(--text)">
                    {compact(m.minor)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <TableToggle caption="Spending by month">
        <thead className="bg-surface-2 text-left"><tr><th className="px-3 py-1.5 font-semibold">Month</th><th className="px-3 py-1.5 text-right font-semibold">Spent</th></tr></thead>
        <tbody className="tabular">
          {months.map((m) => (
            <tr key={m.long} className="border-t border-border"><td className="px-3 py-1">{m.long}</td><td className="px-3 py-1 text-right">{m.minor === null ? "—" : formatMoney(m.minor)}</td></tr>
          ))}
        </tbody>
      </TableToggle>
    </figure>
  );
}

/* -------------------------------------------------------- Category ranking */

function Row({ href, children }: { href?: string; children: ReactNode }) {
  const cls = "flex min-h-11 items-center gap-3 py-2.5";
  return href ? <Link href={href} className={cls + " -mx-2 rounded-md px-2 hover:bg-surface-2/60"}>{children}</Link> : <div className={cls}>{children}</div>;
}

export function CategoryRanking({ rows, totalMinor, limit = 6, linkTo }: {
  rows: { category: Category; minor: number }[]; totalMinor: number; limit?: number;
  /** Each row links to `${linkTo}/${category id}`. */
  linkTo?: string;
}) {
  const sorted = [...rows].sort((a, b) => b.minor - a.minor);
  const shown = sorted.slice(0, limit);
  const rest = sorted.slice(limit).reduce((s, r) => s + r.minor, 0);
  const list = rest > 0 ? [...shown, { category: { id: "_other", name: `${sorted.length - limit} more`, icon: "circle", colour: "gray" }, minor: rest }] : shown;
  const max = Math.max(...list.map((r) => r.minor), 1);
  return (
    <ol className="divide-y divide-border">
      {list.map(({ category, minor }) => {
        const Icon = categoryIcons[category.icon] ?? categoryIcons.circle;
        const pct = totalMinor ? Math.round((minor / totalMinor) * 100) : 0;
        return (
          <li key={category.id}>
            <Row href={category.id === "_other" || !linkTo ? undefined : `${linkTo}/${category.id}`}>
              <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-md" style={{ background: `var(--category-${category.colour}-tint)`, color: `var(--category-${category.colour}-ink)` }}>
                <Icon className="size-[18px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-semibold">{category.name}</span>
                  <span className="shrink-0 text-sm tabular"><span className="font-semibold">{formatMoney(minor)}</span> <span className="text-muted">{pct}%</span></span>
                </span>
                <span aria-hidden className="mt-1.5 block h-1.5 rounded-pill bg-surface-2">
                  <span className="block h-full rounded-pill bg-chart-1" style={{ width: `${(minor / max) * 100}%` }} />
                </span>
              </span>
            </Row>
          </li>
        );
      })}
    </ol>
  );
}

