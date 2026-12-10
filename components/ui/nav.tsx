"use client";

import { ChartColumn, ChevronLeft, ChevronRight, House, Plus, ReceiptText, Target, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { IconButton } from "./primitives";

/* ----------------------------------------------------------------- Tab bar */

const addClass = "mx-1 -mt-5 grid size-14 shrink-0 place-items-center rounded-pill bg-accent text-on-accent shadow-float ring-4 ring-bg transition-transform active:scale-95";

const tabs: { key: string; label: string; icon: LucideIcon; href: string }[] = [
  { key: "home", label: "Home", icon: House, href: "/home" },
  { key: "expenses", label: "Expenses", icon: ReceiptText, href: "/expenses" },
  { key: "insights", label: "Insights", icon: ChartColumn, href: "/insights" },
  { key: "plan", label: "Plan", icon: Target, href: "/plan" },
];

export function TabBar({ active, badges = {}, onAdd, addHref, fixed = true, label = "Main" }: {
  active: string; label?: string; badges?: Record<string, number>; onAdd?: () => void; addHref?: string; fixed?: boolean;
}) {
  const item = (t: (typeof tabs)[number]) => {
    const on = t.key === active;
    const badge = badges[t.key];
    return (
      <Link
        key={t.key}
        href={t.href}
        aria-current={on ? "page" : undefined}
        aria-label={badge ? `${t.label}, ${badge} new` : t.label}
        className="flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold"
      >
        <span className={cn("relative grid h-7 w-12 place-items-center rounded-pill transition-colors", on ? "bg-surface-2 text-fg" : "text-muted")}>
          <t.icon aria-hidden className="size-5" strokeWidth={on ? 2.4 : 2} />
          {badge ? (
            <span aria-hidden className="absolute -right-0.5 -top-1 grid h-4 min-w-4 place-items-center rounded-pill bg-danger px-1 text-[10px] text-on-danger">
              {badge > 9 ? "9+" : badge}
            </span>
          ) : null}
        </span>
        <span className={on ? "text-fg" : "text-muted"}>{t.label}</span>
      </Link>
    );
  };
  return (
    <nav
      aria-label={label}
      className={cn(
        "z-30 mx-auto flex h-16 max-w-[448px] items-center rounded-pill bg-surface/92 px-2 shadow-float backdrop-blur-xl",
        fixed && "fixed inset-x-4 bottom-[max(12px,env(safe-area-inset-bottom))]",
      )}
    >
      {tabs.slice(0, 2).map(item)}
      {addHref ? (
        <Link href={addHref} aria-label="Add expense" className={addClass}>
          <Plus aria-hidden className="size-7" strokeWidth={2.5} />
        </Link>
      ) : (
        <button onClick={onAdd} aria-label="Add expense" className={addClass}>
          <Plus aria-hidden className="size-7" strokeWidth={2.5} />
        </button>
      )}
      {tabs.slice(2).map(item)}
    </nav>
  );
}

/* ------------------------------------------------------------ Month picker */

export function MonthPicker({ label, onPrev, onNext, nextDisabled, onOpen }: {
  label: string; onPrev: () => void; onNext: () => void; nextDisabled?: boolean; onOpen?: () => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <IconButton label="Previous month" icon={ChevronLeft} onClick={onPrev} />
      <button onClick={onOpen} className="min-h-11 min-w-36 rounded-pill px-3 text-lg font-semibold hover:bg-surface-2">{label}</button>
      <IconButton label="Next month" icon={ChevronRight} onClick={onNext} disabled={nextDisabled} />
    </div>
  );
}

/* ------------------------------------------------------------------ Header */

export function ScreenHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-3 px-4 pb-3 pt-[max(16px,env(safe-area-inset-top))]">
      <div>
        {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
        <h1 className="text-2xl">{title}</h1>
      </div>
      {actions && <div className="flex items-center gap-1">{actions}</div>}
    </header>
  );
}
