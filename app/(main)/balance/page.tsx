"use client";

import { ArrowLeftRight, Scale } from "lucide-react";
import { useRouter } from "next/navigation";
import { BackHeader, Screen } from "@/components/app/screen";
import { SettlementRow } from "@/components/ui/expense";
import { BalanceCard, Money } from "@/components/ui/money";
import { useToast } from "@/components/ui/overlay";
import { Card, EmptyState, Skeleton } from "@/components/ui/primitives";
import { api } from "@/lib/data";
import { useCouple, useLive } from "@/lib/data/hooks";
import { dayLabel } from "@/lib/dates";
import Link from "next/link";
import { person } from "@/lib/view";

// S15 Balance: who owes whom, and why.
export default function BalancePage() {
  const router = useRouter();
  const toast = useToast();
  const c = useCouple();
  const bal = useLive(() => api.memberBalances());
  const exp = useLive(() => api.listExpenses({ scope: "shared", limit: 60 }));
  const set = useLive(() => api.listSettlements());
  const cats = useLive(() => api.listCategories());
  if (!c.data) return null;
  const { me, partner, couple } = c.data;
  if (couple.splitRule.mode === "tracking_only") {
    return (
      <Screen>
        <BackHeader title="Balance" back="/home" />
        <div className="px-4 pt-10"><EmptyState icon={Scale} title="No balance to keep" body="You pool your money, so nobody owes anyone. You can change this in Settings." /></div>
      </Screen>
    );
  }
  const net = bal.data?.find((b) => b.memberId === me.id)?.netMinor ?? 0;
  // Each line's effect on the balance from my side: + means my partner owes me more.
  type Line = { key: string; day: string; created: string; title: string; sub: string; effect: number; href?: string };
  const lines: Line[] = [];
  for (const e of exp.data ?? []) {
    const mine = e.shares.find((s) => s.memberId === me.id);
    if (!mine) continue;
    const effect = mine.paidMinor - mine.owedMinor;
    if (!effect) continue;
    const cat = cats.data?.find((k) => k.id === e.categoryId);
    lines.push({ key: e.id, day: e.spentOn, created: e.createdAt, title: e.title || cat?.name || "Expense", sub: `${e.paidBy === me.id ? "You" : partner.name} paid`, effect, href: `/expenses/${e.id}` });
  }
  for (const s of set.data ?? []) {
    lines.push({ key: s.id, day: s.settledOn, created: s.createdAt, title: s.fromMember === me.id ? `You paid ${partner.name}` : `${partner.name} paid you`, sub: "Settled up", effect: s.fromMember === me.id ? s.amountMinor : -s.amountMinor });
  }
  lines.sort((a, b) => b.day.localeCompare(a.day) || b.created.localeCompare(a.created));

  return (
    <Screen>
      <BackHeader title="Balance" back="/home" />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 px-4">
        <BalanceCard me={person(me)} partner={person(partner)} netMinor={net} loading={bal.loading} onSettle={() => router.push("/balance/settle")} />
        <section aria-labelledby="how">
          <h2 id="how" className="mb-2 mt-2 text-lg">How you got here</h2>
          <p className="mb-3 text-sm text-muted">Newest first. Green adds to what {partner.name} owes you; orange adds to what you owe.</p>
          <Card className="overflow-hidden p-0" as="div">
            {!exp.data || !set.data ? (
              <div className="grid gap-2 p-4"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>
            ) : lines.length === 0 ? (
              <EmptyState icon={ArrowLeftRight} title="Nothing yet" body="Shared expenses and payments between you will show here." />
            ) : (
              <ul className="divide-y divide-border">
                {lines.slice(0, 50).map((l) => {
                  const body = (
                    <>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{l.title}</p>
                        <p className="text-sm text-muted">{l.sub} · {dayLabel(l.day)}</p>
                      </div>
                      <Money minor={l.effect} signed tone={l.effect > 0 ? "in" : "out"} />
                    </>
                  );
                  return (
                    <li key={l.key}>
                      {l.href ? <Link href={l.href} className="flex min-h-16 items-center gap-3 px-4 py-2 hover:bg-surface-2/60">{body}</Link>
                        : <div className="flex min-h-16 items-center gap-3 px-4 py-2">{body}</div>}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </section>
        {!!set.data?.length && (
          <section aria-labelledby="hist">
            <h2 id="hist" className="mb-2 mt-2 text-lg">Payments between you</h2>
            <Card className="overflow-hidden p-0" as="div">
              {set.data.map((s) => (
                <div key={s.id} className="flex items-center">
                  <div className="flex-1">
                    <SettlementRow from={person(s.fromMember === me.id ? me : partner)} to={person(s.toMember === me.id ? me : partner)} amountMinor={s.amountMinor}
                      meta={`${s.method.toUpperCase()} · ${dayLabel(s.settledOn)}`} />
                  </div>
                  <button className="mr-3 min-h-11 rounded-pill px-3 text-sm font-semibold text-danger-text hover:bg-surface-2"
                    onClick={async () => { await api.deleteSettlement(s.id); toast({ text: "Payment removed", tone: "success" }); }}>
                    Remove
                  </button>
                </div>
              ))}
            </Card>
          </section>
        )}
      </div>
    </Screen>
  );
}
