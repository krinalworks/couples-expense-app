"use client";

import { ChevronRight, PiggyBank, Repeat, Target, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Screen } from "@/components/app/screen";
import { BudgetMeter } from "@/components/ui/money";
import { Sheet, useToast } from "@/components/ui/overlay";
import { Banner, Button, Card, CardTitle, EmptyState, Skeleton, TextField } from "@/components/ui/primitives";
import { api } from "@/lib/data";
import { useAction, useLive } from "@/lib/data/hooks";
import { daysIn, monthOf, today } from "@/lib/dates";
import { formatMoney, parseAmount } from "@/lib/money";

// S20 Budgets (with S21 as a sheet), and the way into goals and repeating costs.
export default function Plan() {
  const toast = useToast();
  const month = monthOf(today());
  const ins = useLive(() => api.insightsMonth(month, "us"), [month]);
  const budgets = useLive(() => api.listBudgets());
  const [open, setOpen] = useState(false);
  const overall = budgets.data?.find((b) => b.categoryId === null);
  const [amount, setAmount] = useState("");
  const save = useAction(async () => {
    const v = parseAmount(amount.replace(/,/g, ""));
    if (!v) throw new Error("Enter an amount more than zero.");
    await api.setBudget(null, v);
    setOpen(false);
    toast({ text: `Monthly budget set to ${formatMoney(v)}`, tone: "success" });
  });
  const clear = useAction(async () => { await api.clearBudget(null); setOpen(false); toast({ text: "Budget removed", tone: "success" }); });
  const spent = ins.data?.totalMinor ?? 0;
  const dayN = Number(today().slice(8, 10));
  const left = overall ? overall.amountMinor - spent : 0;
  const daysLeft = daysIn(month) - dayN + 1;

  return (
    <Screen tabs>
      <header className="px-4 pb-3 pt-[max(16px,env(safe-area-inset-top))]"><h1 className="text-2xl">Plan</h1></header>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 px-4">
        <Card>
          <CardTitle action={overall && <Button size="sm" variant="ghost" onClick={() => { setAmount(String(overall.amountMinor / 100)); setOpen(true); }}>Edit</Button>}>Monthly budget</CardTitle>
          {!budgets.data || !ins.data ? (
            <Skeleton className="h-16" />
          ) : overall ? (
            <>
              <BudgetMeter label="This month" spentMinor={spent} limitMinor={overall.amountMinor} large />
              {left > 0 && <p className="mt-3 text-sm text-muted">About {formatMoney(Math.floor(left / daysLeft / 100) * 100)} a day for the rest of the month.</p>}
            </>
          ) : (
            <EmptyState icon={Wallet} title="Set a monthly budget" body="One number for everything you spend together. You'll both see how close you are, and get a nudge at 80%."
              action={<Button onClick={() => { setAmount(""); setOpen(true); }}>Set budget</Button>} />
          )}
        </Card>

        <nav aria-label="More planning" className="grid gap-3">
          {[
            { href: "/plan/recurring", icon: Repeat, title: "Repeating costs", body: "Rent, bills and subscriptions in one list" },
            { href: "/plan/goals", icon: Target, title: "Goals", body: "Save for something together" },
          ].map((x) => (
            <Link key={x.href} href={x.href} className="flex min-h-16 items-center gap-3 rounded-lg bg-surface p-4 shadow-card hover:bg-surface-2/60">
              <span className="grid size-10 place-items-center rounded-md bg-accent-soft text-on-accent-soft"><x.icon aria-hidden className="size-5" /></span>
              <span className="flex-1"><span className="block font-semibold">{x.title}</span><span className="block text-sm text-muted">{x.body}</span></span>
              <ChevronRight aria-hidden className="size-5 text-muted" />
            </Link>
          ))}
        </nav>
        <Banner icon={PiggyBank}>Budgets for each category come with Premium.</Banner>
      </div>

      <Sheet open={open} onOpenChange={setOpen} title="Monthly budget" description="For everything you spend together, from this month on."
        footer={
          <div className="grid gap-2">
            <Button block size="lg" loading={save.pending} onClick={() => save.run()}>Save</Button>
            {overall && <Button block variant="ghost" loading={clear.pending} onClick={() => clear.run()} className="text-danger-text">Remove budget</Button>}
          </div>
        }>
        <form onSubmit={(e) => { e.preventDefault(); save.run(); }} className="grid gap-3">
          <TextField label="Amount per month" prefix="₹" inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); save.setError(null); }}
            error={save.error ?? undefined} hint={ins.data?.lastMonthTotalMinor ? `Last month you spent ${formatMoney(ins.data.lastMonthTotalMinor)}.` : undefined} />
        </form>
      </Sheet>
    </Screen>
  );
}
