"use client";

import { CalendarClock, ChevronRight, Plus, Repeat, Sparkles } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { BackHeader, Screen, ScreenSkeleton } from "@/components/app/screen";
import { CategoryIcon } from "@/components/ui/expense";
import { Banner, Card, EmptyState, Skeleton } from "@/components/ui/primitives";
import { api, type Category, type RecurringRule } from "@/lib/data";
import { useCouple, useLive } from "@/lib/data/hooks";
import { addDays, dayLabel, today } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { FREQUENCY_LABEL, perMonth } from "@/lib/recurrence";

/** Shows the screen if the couple's plan includes repeating costs, else a short pitch for Premium. */
export function PremiumGate({ title, children }: { title: string; children: ReactNode }) {
  const plan = useLive(() => api.features());
  if (plan.loading) return <ScreenSkeleton />;
  if (plan.data && !plan.data.features.includes("recurring")) {
    return (
      <Screen>
        <BackHeader title={title} back="/plan" />
        <div className="px-4 pt-8">
          <EmptyState icon={Sparkles} title="Repeating costs come with Premium"
            body="Rent, bills and subscriptions get added on the day, so neither of you has to remember. One plan covers you both."
            action={<Link href="/settings/plans" className="inline-flex h-11 items-center rounded-pill bg-accent px-5 text-sm font-semibold text-on-accent hover:bg-accent-hover">See Premium</Link>} />
        </div>
      </Screen>
    );
  }
  return <>{children}</>;
}

/** S24 Repeating costs: everything that repeats, soonest first. */
export function RecurringList() {
  return (
    <PremiumGate title="Repeating costs">
      <List />
    </PremiumGate>
  );
}

function List() {
  const c = useCouple();
  const rules = useLive(() => api.listRecurring());
  const cats = useLive(() => api.listCategories());
  const add = (
    <Link href="/plan/recurring/new" aria-label="Add a repeating cost"
      className="grid size-11 place-items-center rounded-pill text-accent-text hover:bg-surface-2">
      <Plus aria-hidden className="size-6" />
    </Link>
  );

  let body: ReactNode;
  if (rules.error) {
    body = <EmptyState icon={Repeat} title="Can't load repeating costs" body={rules.error.message} />;
  } else if (!rules.data || !cats.data || !c.data) {
    body = (
      <div className="grid gap-3" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-20" /><Skeleton className="h-16" /><Skeleton className="h-16" />
      </div>
    );
  } else if (rules.data.length === 0) {
    body = (
      <EmptyState icon={Repeat} title="Nothing repeats yet"
        body="Add rent, bills and subscriptions once. They're added on the day, split the way you usually split."
        action={<Link href="/plan/recurring/new" className="inline-flex h-11 items-center rounded-pill bg-accent px-5 text-sm font-semibold text-on-accent hover:bg-accent-hover">Add a repeating cost</Link>} />
    );
  } else {
    const active = rules.data.filter((r) => !r.paused && !(r.endOn && r.nextDueOn > r.endOn));
    const monthly = active.reduce((s, r) => s + (r.scope === "shared" ? perMonth(r.amountMinor, r.frequency) : 0), 0);
    const soon = active.filter((r) => r.nextDueOn <= addDays(today(), 7));
    const names = { [c.data.me.id]: "You", [c.data.partner.id]: c.data.partner.name };
    body = (
      <>
        <Card>
          <p className="text-sm text-muted">Shared repeating costs, per month</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums">{formatMoney(monthly)}</p>
          <p className="mt-1 text-sm text-muted">
            {soon.length ? `${soon.length} due in the next 7 days` : "Nothing due in the next 7 days"} · weekly and yearly costs averaged
          </p>
        </Card>
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-2" aria-label="Repeating costs">
          {rules.data.map((r) => (
            <li key={r.id}><RuleRow rule={r} cat={cats.data!.find((x) => x.id === r.categoryId)} payer={names[r.paidBy] ?? "Someone"} /></li>
          ))}
        </ul>
        <Banner icon={CalendarClock}>Costs are added early in the morning on their date. Edit any of them like a normal expense afterwards.</Banner>
      </>
    );
  }

  return (
    <Screen>
      <BackHeader title="Repeating costs" back="/plan" action={rules.data?.length ? add : undefined} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 px-4 pt-2">{body}</div>
    </Screen>
  );
}

function RuleRow({ rule: r, cat, payer }: { rule: RecurringRule; cat?: Category; payer: string }) {
  const ended = !!r.endOn && r.nextDueOn > r.endOn;
  const name = r.title || cat?.name || "Repeating cost";
  const status = r.paused ? "Paused" : ended ? "Ended" : `Next ${dayLabel(r.nextDueOn)}`;
  return (
    <Link href={`/plan/recurring/${r.id}`}
      className="flex min-h-16 items-center gap-3 rounded-lg bg-surface p-3 shadow-card hover:bg-surface-2/60">
      {cat && <CategoryIcon category={cat} archived={r.paused || ended} />}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{name}</span>
        <span className="block truncate text-sm text-muted">
          {FREQUENCY_LABEL[r.frequency]} · {payer} {payer === "You" ? "pay" : "pays"}{r.scope === "personal" ? " · personal" : ""}
        </span>
        <span className="mt-1 flex flex-wrap gap-1.5 text-xs">
          <span className={r.paused || ended ? "rounded-pill bg-surface-2 px-2 py-0.5 text-muted" : "rounded-pill bg-accent-soft px-2 py-0.5 text-on-accent-soft"}>{status}</span>
          {!r.autoPost && <span className="rounded-pill bg-surface-2 px-2 py-0.5 text-muted">Asks first</span>}
          {r.endOn && !ended && <span className="rounded-pill bg-surface-2 px-2 py-0.5 text-muted">Ends {dayLabel(r.endOn)}</span>}
        </span>
      </span>
      <span className="text-right font-semibold tabular-nums">{formatMoney(r.amountMinor)}</span>
      <ChevronRight aria-hidden className="size-5 shrink-0 text-muted" />
    </Link>
  );
}

