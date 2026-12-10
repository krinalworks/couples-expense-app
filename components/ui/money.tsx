"use client";

import Link from "next/link";
import { ChevronRight, CircleCheck, Delete, Target, TriangleAlert, CircleAlert } from "lucide-react";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { formatMoney, groupTyped, spokenMoney } from "@/lib/money";
import { solid, type Person } from "@/lib/partners";
import { Avatar } from "./people";
import { Button } from "./primitives";

/* ------------------------------------------------------------------- Money */

const moneySize = {
  display: "text-display",
  lg: "text-xl",
  row: "text-base font-semibold tabular",
  sm: "text-sm tabular",
};

export function Money({ minor, size = "row", tone = "plain", signed, hidden, paise, className }: {
  minor: number;
  size?: keyof typeof moneySize;
  tone?: "plain" | "in" | "out" | "muted";
  signed?: boolean;
  hidden?: boolean;
  paise?: "auto" | "always";
  className?: string;
}) {
  if (hidden) {
    return <span aria-label="amount hidden" className={cn(moneySize[size], "text-muted", className)}>₹ ••••</span>;
  }
  const toneCls = { plain: "", in: "text-money-in", out: "text-money-out", muted: "text-muted" }[minor === 0 ? "muted" : tone];
  return (
    <span aria-label={spokenMoney(minor, { paise })} className={cn(moneySize[size], toneCls, className)}>
      {formatMoney(minor, { signed, paise })}
    </span>
  );
}

/* ----------------------------------------------------------- Amount keypad */

const MAX = /^\d{0,10}(\.\d{0,2})?$/;

export function AmountKeypad({ value, onChange, currency = "₹", disabled }: {
  value: string; onChange: (v: string) => void; currency?: string; disabled?: boolean;
}) {
  const [shake, setShake] = useState(0);
  const press = (k: string) => {
    if (disabled) return;
    let next = value;
    if (k === "del") next = value.slice(0, -1);
    else if (k === ".") next = value.includes(".") ? value : (value || "0") + ".";
    else next = value === "0" ? k : value + k;
    if (!MAX.test(next)) {
      setShake((n) => n + 1);
      return;
    }
    if (typeof navigator !== "undefined" && "vibrate" in navigator && !matchMedia("(prefers-reduced-motion: reduce)").matches) navigator.vibrate(8);
    onChange(next);
  };
  return (
    <div>
      <label className="sr-only" htmlFor="amount">Amount in rupees</label>
      <div key={shake} className={cn("flex items-baseline justify-center gap-1 py-4", shake > 0 && "animate-shake")}>
        <span className="text-2xl text-muted">{currency}</span>
        <input
          id="amount"
          inputMode="decimal"
          autoComplete="off"
          value={groupTyped(value)}
          onChange={(e) => {
            const raw = e.target.value.replace(/[^\d.]/g, "");
            if (MAX.test(raw)) onChange(raw);
          }}
          aria-live="polite"
          className={cn(
            "w-[8ch] min-w-0 bg-transparent text-display outline-none field-sizing-content",
            value ? "text-fg" : "text-muted",
          )}
        />
      </div>
      <div className="grid grid-cols-3 gap-2" aria-label="Keypad" role="group">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "del"].map((k) => (
          <button
            key={k}
            type="button"
            disabled={disabled}
            onClick={() => press(k)}
            aria-label={k === "del" ? "Delete" : k === "." ? "Decimal point" : k}
            className="grid h-14 place-items-center rounded-md bg-surface-2 text-xl font-semibold text-fg transition-colors active:bg-border disabled:opacity-45"
          >
            {k === "del" ? <Delete aria-hidden className="size-6" /> : k}
          </button>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------- Contribution bar */

export function ContributionBar({ a, b, aMinor, bMinor }: { a: Person; b: Person; aMinor: number; bMinor: number }) {
  const total = aMinor + bMinor;
  if (total === 0) {
    return (
      <div>
        <div className="h-3 rounded-pill bg-surface-2" />
        <p className="mt-2 text-sm text-muted">No shared spending yet</p>
      </div>
    );
  }
  const pa = Math.round((aMinor / total) * 1000) / 10;
  const pb = Math.round((100 - pa) * 10) / 10;
  const sentence = `${a.name} paid ${formatMoney(aMinor)} (${pa}%), ${b.name} paid ${formatMoney(bMinor)} (${pb}%)`;
  return (
    <figure aria-label={sentence} className="m-0">
      <div aria-hidden className="flex h-3 gap-0.5 overflow-hidden rounded-pill">
        {aMinor > 0 && <div className="h-full rounded-pill" style={{ width: `${pa}%`, background: solid(a.colour) }} />}
        {bMinor > 0 && <div className="h-full rounded-pill" style={{ width: `${pb}%`, background: solid(b.colour) }} />}
      </div>
      <figcaption aria-hidden className="mt-2.5 flex justify-between gap-3 text-sm">
        {[[a, aMinor, pa], [b, bMinor, pb]].map(([p, m, pct], i) => (
          <span key={i} className={cn("flex items-center gap-2", i === 1 && "flex-row-reverse text-right")}>
            <span className="size-2.5 shrink-0 rounded-pill" style={{ background: solid((p as Person).colour) }} />
            <span>
              <span className="block font-semibold">{(p as Person).name} · {pct as number}%</span>
              <span className="block text-muted tabular">{formatMoney(m as number)}</span>
            </span>
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

/* ------------------------------------------------------------ Balance card */

export function BalanceCard({ me, partner, netMinor, onSettle, loading, detailsHref }: {
  me: Person; partner: Person; /** > 0: partner owes me */ netMinor: number; onSettle?: () => void; loading?: boolean;
  /** Adds a "Details" link to the balance screen. */
  detailsHref?: string;
}) {
  if (loading) {
    return (
      <div aria-busy="true" className="rounded-lg bg-surface p-4 shadow-card">
        <div className="h-4 w-24 animate-shimmer rounded-sm bg-surface-2" />
        <div className="mt-2 h-7 w-36 animate-shimmer rounded-sm bg-surface-2" />
      </div>
    );
  }
  const settled = netMinor === 0;
  const owesMe = netMinor > 0;
  const who = owesMe ? partner : me;
  return (
    <div className="rounded-lg bg-surface p-4 shadow-card">
      <div className="flex items-center gap-3">
        {settled ? (
          <span className="grid size-10 place-items-center rounded-pill bg-success-soft text-on-success-soft">
            <CircleCheck aria-hidden className="size-5" />
          </span>
        ) : (
          <Avatar person={who} size={40} decorative />
        )}
        <div className="flex-1">
          <p className="text-sm text-muted">
            {settled ? "You're square" : owesMe ? `${partner.name} owes you` : `You owe ${partner.name}`}
          </p>
          {settled ? (
            <p className="text-xl">All settled</p>
          ) : (
            <Money minor={Math.abs(netMinor)} size="lg" tone={owesMe ? "in" : "out"} />
          )}
        </div>
        {detailsHref && (
          <Link href={detailsHref} className="inline-flex min-h-11 items-center gap-0.5 text-sm font-semibold text-accent-text">
            Details <ChevronRight aria-hidden className="size-4" />
          </Link>
        )}
      </div>
      {!settled && onSettle && (
        <Button className="mt-4" block size="md" onClick={onSettle}>Settle up</Button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ Budget meter */

export function BudgetMeter({ label, spentMinor, limitMinor, large }: {
  label: string; spentMinor: number; limitMinor: number; large?: boolean;
}) {
  const pct = limitMinor > 0 ? (spentMinor / limitMinor) * 100 : 0;
  const state = pct >= 100 ? "over" : pct >= 80 ? "close" : "ok";
  const fill = { ok: "var(--chart-1)", close: "var(--status-warning)", over: "var(--status-critical)" }[state];
  const left = limitMinor - spentMinor;
  const status =
    state === "over" ? `Over by ${formatMoney(-left)}` : state === "close" ? `Close to the limit · ${formatMoney(left)} left` : `${formatMoney(left)} left`;
  const valueText = `${label}: ${formatMoney(spentMinor)} of ${formatMoney(limitMinor)} (${Math.round(pct)}%). ${status}`;
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <span className={cn(large ? "text-base font-semibold" : "text-sm font-semibold")}>{label}</span>
        <span className="text-sm tabular text-muted">
          <span className="font-semibold text-fg">{formatMoney(spentMinor)}</span> of {formatMoney(limitMinor)}
        </span>
      </div>
      <div
        role="meter"
        aria-label={`${label} budget`}
        aria-valuemin={0}
        aria-valuemax={limitMinor / 100}
        aria-valuenow={Math.min(spentMinor, limitMinor) / 100}
        aria-valuetext={valueText}
        className={cn("overflow-hidden rounded-pill bg-surface-2", large ? "h-3" : "h-2")}
      >
        <div className="h-full rounded-pill transition-[width] duration-[var(--motion-slow)]" style={{ width: `${Math.min(pct, 100)}%`, background: fill }} />
      </div>
      <p
        aria-hidden
        className={cn(
          "mt-1.5 flex items-center gap-1 text-xs",
          state === "over" ? "text-danger-text" : state === "close" ? "text-warning-text" : "text-muted",
        )}
      >
        {state === "over" ? <CircleAlert className="size-3.5" /> : state === "close" ? <TriangleAlert className="size-3.5" /> : null}
        {status}
      </p>
    </div>
  );
}

/* --------------------------------------------------------------- Goal card */

export function GoalCard({ name, targetMinor, byA, byB, a, b, due, reached, overdue, icon }: {
  name: string; targetMinor: number; byA: number; byB: number; a: Person; b: Person;
  due?: string; reached?: boolean; overdue?: boolean; icon?: ReactNode;
}) {
  const saved = byA + byB;
  const pct = Math.min(100, Math.round((saved / targetMinor) * 100));
  const wa = (byA / Math.max(targetMinor, saved)) * 100;
  const wb = (byB / Math.max(targetMinor, saved)) * 100;
  return (
    <article className="rounded-lg bg-surface p-4 shadow-card">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-md bg-accent-soft text-on-accent-soft">{icon ?? <Target aria-hidden className="size-5" />}</span>
        <div className="flex-1">
          <h3 className="text-base font-semibold">{name}</h3>
          <p className={cn("text-sm", overdue ? "text-warning-text" : reached ? "text-success-text" : "text-muted")}>
            {reached ? "Reached!" : overdue ? "Target date passed" : due ? `By ${due}` : "No date"}
          </p>
        </div>
        {reached && <CircleCheck aria-hidden className="size-6 text-success-text" />}
      </div>
      <div
        role="meter"
        aria-label={`${name} goal`}
        aria-valuemin={0}
        aria-valuemax={targetMinor / 100}
        aria-valuenow={Math.min(saved, targetMinor) / 100}
        aria-valuetext={`${formatMoney(saved)} of ${formatMoney(targetMinor)} saved, ${pct}%. ${a.name} ${formatMoney(byA)}, ${b.name} ${formatMoney(byB)}`}
        className="mt-4 flex h-3 gap-0.5 overflow-hidden rounded-pill bg-surface-2"
      >
        {byA > 0 && <div className="h-full rounded-pill" style={{ width: `${wa}%`, background: solid(a.colour) }} />}
        {byB > 0 && <div className="h-full rounded-pill" style={{ width: `${wb}%`, background: solid(b.colour) }} />}
      </div>
      <div aria-hidden className="mt-2 flex justify-between text-sm">
        <span><span className="font-semibold tabular">{formatMoney(saved)}</span> <span className="text-muted">of {formatMoney(targetMinor)}</span></span>
        <span className="text-muted">{pct}%</span>
      </div>
    </article>
  );
}
