"use client";

import { SearchX } from "lucide-react";
import { useParams } from "next/navigation";
import { BackHeader, Screen, ScreenSkeleton } from "@/components/app/screen";
import { MonthlyBars } from "@/components/ui/charts";
import { CategoryIcon, DayHeader, ExpenseRow } from "@/components/ui/expense";
import { Money } from "@/components/ui/money";
import { Card, CardTitle, EmptyState } from "@/components/ui/primitives";
import { api } from "@/lib/data";
import { useCouple, useLive } from "@/lib/data/hooks";
import { addMonths, dayLabel, monthName, monthOf, today } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { byDay, expenseRow } from "@/lib/view";

// S19 Category drill-down: six months of one category, and its expenses.
export function CategoryDetail() {
  const { id } = useParams<{ id: string }>();
  const c = useCouple();
  const cats = useLive(() => api.listCategories());
  const from = `${addMonths(monthOf(today()), -5)}-01`;
  const list = useLive(() => api.listExpenses({ categories: [id], from, scope: "shared" }), [id]);
  if (!c.data || !cats.data || !list.data) return <ScreenSkeleton />;
  const cat = cats.data.find((k) => k.id === id);
  if (!cat) {
    return <Screen><BackHeader title="Category" back="/insights" /><div className="px-4 pt-10"><EmptyState icon={SearchX} title="Category not found" body="It may have been removed." /></div></Screen>;
  }
  const months = Array.from({ length: 6 }, (_, i) => addMonths(monthOf(today()), i - 5));
  const totals = months.map((m) => list.data!.filter((e) => monthOf(e.spentOn) === m).reduce((s, e) => s + e.amountMinor, 0));
  const finished = totals.slice(0, 5).filter((t) => t > 0);
  const avg = finished.length ? Math.round(finished.reduce((a, b) => a + b, 0) / finished.length) : 0;
  return (
    <Screen>
      <BackHeader title={cat.name} back="/insights" />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 px-4">
        <Card>
          <div className="flex items-center gap-3">
            <CategoryIcon category={cat} />
            <div>
              <p className="text-sm text-muted">{monthName(monthOf(today()))} so far</p>
              <Money minor={totals[5]} size="lg" />
            </div>
          </div>
          {avg > 0 && <p className="mt-2 text-sm text-muted">Usually about {formatMoney(Math.round(avg / 100) * 100)} a month</p>}
        </Card>
        <Card>
          <CardTitle>Last 6 months</CardTitle>
          <MonthlyBars initial={5} months={months.map((m, i) => ({ label: monthName(m, { short: true }), long: monthName(m, { year: true }), minor: totals[i] || null }))} />
        </Card>
        {list.data.length === 0 ? (
          <EmptyState icon={SearchX} title="Nothing here yet" body={`No shared ${cat.name.toLowerCase()} in the last six months.`} />
        ) : (
          byDay(list.data).slice(0, 40).map((d) => (
            <Card key={d.day} className="overflow-hidden p-0" as="div">
              <DayHeader label={dayLabel(d.day)} totalMinor={d.total} />
              {d.items.map((e) => <ExpenseRow key={e.id} e={expenseRow(e, cats.data!, c.data!.me, c.data!.partner)} href={`/expenses/${e.id}`} />)}
            </Card>
          ))
        )}
      </div>
    </Screen>
  );
}
