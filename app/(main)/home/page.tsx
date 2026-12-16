"use client";

import { Bell, ChevronRight, Plus, ReceiptText, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { InstallCard } from "@/components/app/install";
import { PushCard } from "@/components/app/notifications";
import { Screen } from "@/components/app/screen";
import { retryPending } from "@/lib/data/offline";
import { ExpenseRow } from "@/components/ui/expense";
import { BalanceCard, BudgetMeter, ContributionBar, Money } from "@/components/ui/money";
import { Avatar } from "@/components/ui/people";
import { Banner, Button, Card, CardTitle, EmptyState, Skeleton } from "@/components/ui/primitives";
import { api } from "@/lib/data";
import { useCouple, useLive } from "@/lib/data/hooks";
import { monthName, monthOf, today } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { expenseRow, person } from "@/lib/view";

// S08 Home: this month at a glance.
export default function Home() {
  const router = useRouter();
  const c = useCouple();
  const month = monthOf(today());
  const ins = useLive(() => api.insightsMonth(month, "us"), [month]);
  const bal = useLive(() => api.memberBalances());
  const recent = useLive(() => api.listExpenses({ limit: 5 }));
  const cats = useLive(() => api.listCategories());
  const unread = useLive(async () => (await api.listActivity()).filter((a) => a.unread).length);
  if (!c.data) return null;
  const { couple, me, partner } = c.data;
  const tracking = couple.splitRule.mode === "tracking_only";
  const net = bal.data?.find((b) => b.memberId === me.id)?.netMinor ?? 0;
  const i = ins.data;
  const diff = i ? i.totalMinor - i.lastMonthSameDayMinor : 0;
  const mineP = i?.byPayer.find((b) => b.memberId === me.id)?.minor ?? 0;
  const theirsP = i?.byPayer.find((b) => b.memberId === partner.id)?.minor ?? 0;
  const empty = recent.data && recent.data.length === 0;

  return (
    <Screen tabs>
      <header className="flex items-center gap-3 px-4 pb-2 pt-[max(16px,env(safe-area-inset-top))]">
        <Link href="/settings" aria-label="Settings" className="rounded-pill"><Avatar person={person(me)} size={40} decorative /></Link>
        <div className="flex-1">
          <p className="text-sm text-muted">{couple.name ?? `${me.name} & ${partner.name}`}</p>
          <h1 className="text-xl">{monthName(month)}</h1>
        </div>
        <Link href="/activity" aria-label={unread.data ? `Activity, ${unread.data} new` : "Activity"} className="relative grid size-11 place-items-center rounded-pill hover:bg-surface-2">
          <Bell aria-hidden className="size-5" />
          {!!unread.data && <span aria-hidden className="absolute right-2 top-2 size-2.5 rounded-pill bg-danger ring-2 ring-bg" />}
        </Link>
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 px-4">
        {!partner.userId && (
          <Banner icon={UserPlus} action={<Button size="sm" variant="secondary" onClick={() => router.push("/setup/invite")}>Invite</Button>}>
            {partner.name} hasn&apos;t joined yet. Everything you add now will be there when they do.
          </Banner>
        )}
        <InstallCard />
        <PushCard />

        <Card>
          {i ? (
            <>
              <p className="text-sm text-muted">Spent together this month</p>
              <Money minor={i.totalMinor} size="display" className="mt-1 block" />
              {i.lastMonthSameDayMinor > 0 && (
                <p className="mt-1 text-sm text-muted">
                  {formatMoney(Math.abs(diff))} {diff <= 0 ? "less" : "more"} than this time last month
                </p>
              )}
              {i.budget ? (
                <div className="mt-4"><BudgetMeter label="Monthly budget" spentMinor={i.totalMinor} limitMinor={i.budget} /></div>
              ) : (
                <Link href="/plan" className="mt-3 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-accent-text">Set a monthly budget <ChevronRight aria-hidden className="size-4" /></Link>
              )}
            </>
          ) : (
            <div className="grid gap-2"><Skeleton className="h-4 w-40" /><Skeleton className="h-10 w-48" /><Skeleton className="h-3 w-56" /></div>
          )}
        </Card>

        {!tracking && (
          <BalanceCard me={person(me)} partner={person(partner)} netMinor={net} loading={bal.loading} detailsHref="/balance"
            onSettle={net !== 0 ? () => router.push("/balance/settle") : undefined} />
        )}

        {i && mineP + theirsP > 0 && (
          <Card>
            <CardTitle>Who paid this month</CardTitle>
            <ContributionBar a={{ ...person(me), name: "You" }} b={person(partner)} aMinor={mineP} bMinor={theirsP} />
          </Card>
        )}

        <Card className="overflow-hidden p-0">
          <div className="flex items-center justify-between px-4 pt-4">
            <h2 className="text-lg">Latest</h2>
            {!empty && <Link href="/expenses" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent-text">See all</Link>}
          </div>
          {empty ? (
            <EmptyState icon={ReceiptText} title="Your first expense goes here"
              body={`Tap + and add the last thing you paid for.${partner.userId ? ` ${partner.name} sees it straight away.` : ""}`}
              action={<Button icon={Plus} onClick={() => router.push("/add")}>Add expense</Button>} />
          ) : recent.data && cats.data ? (
            <div className="pb-2">{recent.data.map((e) => <ExpenseRow key={e.id} e={expenseRow(e, cats.data!, me, partner)} href={`/expenses/${e.id}`} onRetry={() => void retryPending(e.clientId)} />)}</div>
          ) : (
            <div className="grid gap-2 p-4"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>
          )}
        </Card>
      </div>
    </Screen>
  );
}
