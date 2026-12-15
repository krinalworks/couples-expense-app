"use client";

import {
  ArrowLeftRight, CircleAlert, Gift, HeartHandshake, Lock, Paperclip, Repeat, Search, SlidersHorizontal,
  User, Users, X, type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { RadioGroup } from "radix-ui";
import type { ReactNode } from "react";
import { categoryIcons, type Category } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { Avatar } from "./people";
import { formatMoney } from "@/lib/money";
import type { Person } from "@/lib/partners";
import { Money } from "./money";
import { SyncBadge } from "./primitives";

/* ----------------------------------------------------------- Category icon */

const tileSize = { sm: "size-7 rounded-sm", md: "size-10 rounded-md", lg: "size-14 rounded-lg" };
const glyphSize = { sm: "size-4", md: "size-5", lg: "size-7" };

export function CategoryIcon({ category, size = "md", archived, label }: {
  category: Category; size?: keyof typeof tileSize; archived?: boolean; label?: boolean;
}) {
  const Icon = categoryIcons[category.icon] ?? categoryIcons.circle;
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label ? category.name : undefined}
      aria-hidden={label ? undefined : true}
      className={cn("inline-grid shrink-0 place-items-center", tileSize[size])}
      style={{
        background: archived ? "var(--surface-2)" : `var(--category-${category.colour}-tint)`,
        color: archived ? "var(--text-muted)" : `var(--category-${category.colour}-ink)`,
      }}
    >
      <Icon className={glyphSize[size]} strokeWidth={2} />
    </span>
  );
}

/* ----------------------------------------------------------- Category chips */

const chipBase =
  "inline-flex h-10 shrink-0 items-center gap-2 rounded-pill bg-surface-2 pl-1.5 pr-3.5 text-sm font-semibold text-fg transition-colors data-[state=checked]:bg-accent-soft data-[state=checked]:text-on-accent-soft data-[state=checked]:ring-2 data-[state=checked]:ring-accent disabled:opacity-45";

/** One category per expense: a radio group of chips, scrolling sideways. */
export function CategoryChips({ categories, value, onChange, label = "Category" }: {
  categories: Category[]; value?: string; onChange: (id: string) => void; label?: string;
}) {
  return (
    <RadioGroup.Root
      aria-label={label}
      value={value}
      onValueChange={onChange}
      orientation="horizontal"
      className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none]"
    >
      {categories.map((c) => (
        <RadioGroup.Item key={c.id} value={c.id} className={chipBase}>
          <CategoryIcon category={c} size="sm" />
          {c.name}
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}

/* ------------------------------------------------------------ For selector */

export type ForChoice = "us" | "me" | "partner" | "treat";

export function ForSelector({ value, onChange, partner, amountMinor, partnerShareMinor, hint: hintOverride, tracking }: {
  value: ForChoice; onChange: (v: ForChoice) => void; partner: Person; amountMinor: number; partnerShareMinor: number;
  /** Replaces the built-in line under the choices. */
  hint?: string;
  /** Tracking-only couples: nobody owes, so hide Partner and Treat. */
  tracking?: boolean;
}) {
  const options: { v: ForChoice; label: string; icon: LucideIcon }[] = [
    { v: "us", label: "Us", icon: Users },
    { v: "me", label: "Me", icon: User },
    { v: "partner", label: partner.name, icon: HeartHandshake },
    { v: "treat", label: "Treat", icon: Gift },
  ];
  const hint = {
    us: amountMinor ? `Split by your rule · ${partner.name} owes ${formatMoney(partnerShareMinor)}` : "Split by your rule",
    me: "Just yours · nothing owed",
    partner: amountMinor ? `For ${partner.name} · they owe ${formatMoney(amountMinor)}` : `You paid for ${partner.name}`,
    treat: "Your treat · nobody owes",
  }[value];
  const shown = tracking ? options.filter((o) => o.v === "us" || o.v === "me") : options;
  return (
    <div>
      <RadioGroup.Root aria-label="Who is it for" value={value} onValueChange={(v) => onChange(v as ForChoice)} orientation="horizontal" className={cn("grid gap-2", tracking ? "grid-cols-2" : "grid-cols-4")}>
        {shown.map((o) => (
          <RadioGroup.Item key={o.v} value={o.v} className={cn(chipBase, "h-14 flex-col justify-center gap-0.5 rounded-md px-1 text-[13px]")}>
            <o.icon aria-hidden className="size-4 shrink-0" />
            <span className="max-w-full truncate">{o.label}</span>
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
      <p aria-live="polite" className="mt-2 text-sm text-muted">{hintOverride ?? hint}</p>
    </div>
  );
}

/* ------------------------------------------------------------- Expense row */

export interface ExpenseRowData {
  id: string;
  title: string;
  category: Category;
  amountMinor: number;
  paidBy: Person;
  meta?: string;
  personal?: boolean;
  isPrivate?: boolean;
  recurring?: boolean;
  photo?: boolean;
  deleted?: boolean;
  sync?: "synced" | "waiting" | "failed";
}

export function ExpenseRow({ e, href = "#", onRestore, onRetry }: { e: ExpenseRowData; href?: string; onRestore?: () => void; onRetry?: () => void }) {
  const label = `${e.title}, ${formatMoney(e.amountMinor)}, paid by ${e.paidBy.name}${e.meta ? `, ${e.meta}` : ""}${e.recurring ? ", repeats" : ""}${e.deleted ? ", deleted" : ""}${e.sync === "waiting" ? ", waiting to sync" : e.sync === "failed" ? ", not synced" : ""}`;
  return (
    <div className="relative flex min-h-16 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-surface-2/60 active:bg-surface-2">
      <CategoryIcon category={e.category} archived={e.deleted} />
      <div className="min-w-0 flex-1">
        <Link href={href} aria-label={label} className={cn("block truncate text-base font-semibold after:absolute after:inset-0 after:content-['']", e.deleted && "text-muted line-through")}>
          {e.title}
        </Link>
        <div className="flex items-center gap-1.5 text-sm text-muted">
          <span className="truncate">{e.paidBy.name} paid{e.meta ? ` · ${e.meta}` : ""}</span>
          {e.isPrivate && <Lock aria-label="Private" className="size-3.5 shrink-0" />}
          {e.recurring && <Repeat aria-label="Repeats" className="size-3.5 shrink-0" />}
          {e.photo && <Paperclip aria-label="Has a receipt" className="size-3.5 shrink-0" />}
        </div>
        {e.sync && e.sync !== "synced" && (
          <div className="relative z-10"><SyncBadge state={e.sync} onRetry={onRetry} /></div>
        )}
      </div>
      {e.deleted && onRestore ? (
        <button onClick={onRestore} className="relative z-10 h-8 rounded-pill bg-surface-2 px-3 text-sm font-semibold text-accent-text">Restore</button>
      ) : (
        <Money minor={e.amountMinor} className={cn(e.deleted && "text-muted line-through")} />
      )}
    </div>
  );
}

export function SettlementRow({ from, to, amountMinor, meta }: { from: Person; to: Person; amountMinor: number; meta: string }) {
  return (
    <div className="flex min-h-16 items-center gap-3 px-4 py-2.5">
      <span aria-hidden className="grid size-10 place-items-center rounded-md bg-success-soft text-on-success-soft">
        <ArrowLeftRight className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-base font-semibold">{from.name} paid {to.name}</p>
        <p className="text-sm text-muted">{meta}</p>
      </div>
      <Money minor={amountMinor} />
    </div>
  );
}

/* -------------------------------------------------------------- Day header */

export function DayHeader({ label, totalMinor }: { label: string; totalMinor: number }) {
  return (
    <h2 className="sticky top-0 z-10 flex items-center justify-between bg-bg/95 px-4 py-2 text-sm font-semibold text-muted backdrop-blur">
      <span>{label}</span>
      <span className="tabular">{formatMoney(totalMinor)}</span>
    </h2>
  );
}

/* -------------------------------------------------------------- Search bar */

export function SearchBar({ value, onChange, filterCount = 0, onFilters }: {
  value: string; onChange: (v: string) => void; filterCount?: number; onFilters?: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <label className="flex h-11 flex-1 items-center gap-2 rounded-pill bg-surface-2 px-4 focus-within:ring-2 focus-within:ring-accent">
        <Search aria-hidden className="size-4 text-muted" />
        <span className="sr-only">Search expenses</span>
        <input
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Search by name, note or amount"
          className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
        />
        {value && (
          <button aria-label="Clear search" onClick={() => onChange("")} className="relative grid size-6 place-items-center rounded-pill bg-border-input text-surface after:absolute after:-inset-2.5 after:content-['']">
            <X aria-hidden className="size-3.5" strokeWidth={3} />
          </button>
        )}
      </label>
      {onFilters && (
        <button
          onClick={onFilters}
          aria-label={filterCount ? `Filters, ${filterCount} on` : "Filters"}
          className="relative grid size-11 place-items-center rounded-pill bg-surface-2"
        >
          <SlidersHorizontal aria-hidden className="size-5" />
          {filterCount > 0 && (
            <span aria-hidden className="absolute -right-0.5 -top-0.5 grid size-5 place-items-center rounded-pill bg-accent text-xs font-semibold text-on-accent">{filterCount}</span>
          )}
        </button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------- Filter chip */

export function FilterChip({ label, active, onToggle, onRemove }: {
  label: string; active?: boolean; onToggle?: () => void; onRemove?: () => void;
}) {
  if (onRemove) {
    return (
      <span className="inline-flex h-9 items-center gap-1 rounded-pill bg-accent-soft pl-3.5 pr-1 text-sm font-semibold text-on-accent-soft">
        {label}
        <button aria-label={`Remove filter: ${label}`} onClick={onRemove} className="relative grid size-7 place-items-center rounded-pill after:absolute after:-inset-1 after:content-['']">
          <X aria-hidden className="size-4" />
        </button>
      </span>
    );
  }
  return (
    <button
      aria-pressed={active}
      onClick={onToggle}
      className={cn(
        "relative inline-flex h-9 items-center rounded-pill px-3.5 text-sm font-semibold after:absolute after:-inset-y-1 after:inset-x-0 after:content-['']",
        active ? "bg-accent-soft text-on-accent-soft" : "bg-surface-2 text-fg",
      )}
    >
      {label}
    </button>
  );
}

/* -------------------------------------------------------------- Date chips */

export function DateChips({ value, onChange, custom }: {
  value: "today" | "yesterday" | "custom"; onChange: (v: "today" | "yesterday" | "custom") => void; custom?: string;
}) {
  return (
    <RadioGroup.Root aria-label="Date" value={value} onValueChange={(v) => onChange(v as never)} orientation="horizontal" className="flex gap-2">
      {[["today", "Today"], ["yesterday", "Yesterday"], ["custom", custom ?? "Pick a date"]].map(([v, l]) => (
        <RadioGroup.Item key={v} value={v} className={cn(chipBase, "h-9 px-3.5")}>{l}</RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}

/* ------------------------------------------------------------ Activity row */

export function ActivityRow({ who, text, detail, when, unread, icon, action }: {
  who?: Person; text: ReactNode; detail?: ReactNode; when: string; unread?: boolean; icon?: ReactNode; action?: ReactNode;
}) {
  return (
    <div className="flex gap-3 px-4 py-3">
      <div className="relative shrink-0">
        {who ? <Avatar person={who} size={32} decorative /> : icon}
        {unread && <span aria-hidden className="absolute -left-2.5 top-1/2 size-2 -translate-y-1/2 rounded-pill bg-accent" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm", unread ? "font-semibold text-fg" : "text-muted")}>
          {unread && <span className="sr-only">New: </span>}
          {text}
        </p>
        {detail && <p className="mt-0.5 text-sm text-muted">{detail}</p>}
        <p className="mt-0.5 text-xs text-muted">{when}</p>
        {action && <div className="mt-2">{action}</div>}
      </div>
    </div>
  );
}

export function AlertIcon() {
  return (
    <span aria-hidden className="grid size-10 place-items-center rounded-md bg-warning-soft text-on-warning-soft">
      <CircleAlert className="size-5" />
    </span>
  );
}
