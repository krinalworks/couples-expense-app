"use client";

import { ChartColumn } from "lucide-react";
import { useState } from "react";
import { Screen } from "@/components/app/screen";
import { CategoryRanking, DailyLine, MonthlyBars } from "@/components/ui/charts";
import { ContributionBar, Money } from "@/components/ui/money";
import { MonthPicker } from "@/components/ui/nav";
import { Card, CardTitle, EmptyState, Segmented, Skeleton } from "@/components/ui/primitives";
import { api, type MonthInsights } from "@/lib/data";
import { useCouple, useLive } from "@/lib/data/hooks";
import { addMonths, monthName, monthOf, today } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { person } from "@/lib/view";

// S17 Insights: month, and S18 year (a first version).
export default function Insights() {
  const c = useCouple();
  const current = monthOf(today());
  const [month, setMonth] = useState(current);
  const [period, setPeriod] = useState<"month" | "year">("month");
  const [view, setView] = useState<"us" | "me">("us");
  const ins = useLive(() => api.insightsMonth(month, view), [month, view]);
  const year = month.slice(0, 4);
  const months = useLive(async () => {
    const list: MonthInsights[] = [];
    for (let i = 5; i >= 0; i--) list.push(await api.insightsMonth(addMonths(month, -i), view));
    return list;
  }, [month, view]);
  const yearData = useLive(async () => {
    if (period !== "year") return null;
    const list: MonthInsights[] = [];
    for (let m = 1; m <= 12; m++) {
      const key = `${year}-${String(m).padStart(2, "0")}`;
      if (key > current) break;
      list.push(await api.insightsMonth(key, view));
    }
    return list;
  }, [year, view, period]);
  const cats = useLive(() => api.listCategories());
  if (!c.data) return null;
  const { me, partner } = c.data;
  const i = ins.data;

  return (
    <Screen tabs>
      <header className="grid grid-cols-[minmax(0,1fr)] gap-3 px-4 pb-3 pt-[max(16px,env(safe-area-inset-top))]">
        <h1 className="text-2xl">Insights</h1>
        <div className="grid grid-cols-2 gap-2">
          <Segmented label="Whose spending" value={view} onChange={setView} options={[{ value: "us", label: "Us" }, { value: "me", label: "Me" }]} />
          <Segmented label="Period" value={period} onChange={setPeriod} options={[{ value: "month", label: "Month" }, { value: "year", label: "Year" }]} />
        </div>
        {period === "month" && (
          <MonthPicker label={monthName(month, { year: month.slice(0, 4) !== current.slice(0, 4) })} onPrev={() => setMonth(addMonths(month, -1))} onNext={() => setMonth(addMonths(month, 1))} nextDisabled={month >= current} />
        )}
      </header>

      {period === "year" ? (
        <YearView data={yearData.data} year={year} cats={cats.data ?? []} />
      ) : !i ? (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 px-4"><Skeleton className="h-28" /><Skeleton className="h-48" /></div>
      ) : i.count === 0 ? (
        <div className="px-4"><Card><EmptyState icon={ChartColumn} title={`Nothing in ${monthName(month)}`} body={view === "me" ? "Your share of shared expenses and anything just yours shows here." : "Add a few expenses and this fills in."} /></Card></div>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 px-4">
          <Card>
            <p className="text-sm text-muted">{view === "us" ? "Spent together" : "Your part"} in {monthName(month)}</p>
            <Money minor={i.totalMinor} size="display" className="block" />
            {i.lastMonthSameDayMinor > 0 && (
              <p className="mt-1 text-sm text-muted">
                {i.today ? "By this day last month" : "Last month"}: {formatMoney(i.today ? i.lastMonthSameDayMinor : i.lastMonthTotalMinor)}
              </p>
            )}
            <p className="mt-1 text-sm text-muted">{i.count} expense{i.count === 1 ? "" : "s"}</p>
          </Card>
          {view === "us" && (
            <Card>
              <CardTitle>Who paid</CardTitle>
              <ContributionBar a={{ ...person(me), name: "You" }} b={person(partner)} aMinor={i.byPayer.find((b) => b.memberId === me.id)?.minor ?? 0} bMinor={i.byPayer.find((b) => b.memberId === partner.id)?.minor ?? 0} />
            </Card>
          )}
          <Card>
            <CardTitle>Where it went</CardTitle>
            <CategoryRanking linkTo="/insights/category" totalMinor={i.totalMinor} rows={i.categories.map((r) => ({ category: cats.data?.find((k) => k.id === r.categoryId) ?? { id: r.categoryId, name: "Other", icon: "circle", colour: "gray" }, minor: r.minor }))} />
          </Card>
          <Card>
            <CardTitle>Day by day</CardTitle>
            <DailyLine cumulative={i.days.reduce<number[]>((acc, v) => [...acc, (acc.at(-1) ?? 0) + v], [])} usual={i.usualCumulative} daysInMonth={i.daysInMonth} monthLabel={monthName(month)} />
          </Card>
          <Card>
            <CardTitle>Last 6 months</CardTitle>
            {months.data ? (
              <MonthlyBars initial={5} months={months.data.map((m) => ({ label: monthName(m.month, { short: true }), long: m.month === current ? `${monthName(m.month)} so far` : monthName(m.month, { year: true }), minor: m.count ? m.totalMinor : null }))} />
            ) : <Skeleton className="h-40" />}
          </Card>
        </div>
      )}
    </Screen>
  );
}

function YearView({ data, year, cats }: { data?: MonthInsights[] | null; year: string; cats: { id: string; name: string; icon: string; colour: string }[] }) {
  if (!data) return <div className="grid grid-cols-[minmax(0,1fr)] gap-3 px-4"><Skeleton className="h-28" /><Skeleton className="h-48" /></div>;
  const total = data.reduce((s, m) => s + m.totalMinor, 0);
  const withData = data.filter((m) => m.count);
  const byCat = new Map<string, number>();
  data.forEach((m) => m.categories.forEach((r) => byCat.set(r.categoryId, (byCat.get(r.categoryId) ?? 0) + r.minor)));
  if (!withData.length) return <div className="px-4"><Card><EmptyState icon={ChartColumn} title={`Nothing in ${year} yet`} body="Your year fills in month by month." /></Card></div>;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 px-4">
      <Card>
        <p className="text-sm text-muted">{year} so far</p>
        <Money minor={total} size="display" className="block" />
        <p className="mt-1 text-sm text-muted">About {formatMoney(Math.round(total / withData.length / 100) * 100)} a month</p>
      </Card>
      <Card>
        <CardTitle>Month by month</CardTitle>
        <MonthlyBars initial={data.length - 1} months={data.map((m) => ({ label: monthName(m.month, { short: true }), long: monthName(m.month, { year: true }), minor: m.count ? m.totalMinor : null }))} />
      </Card>
      <Card>
        <CardTitle>Top categories</CardTitle>
        <CategoryRanking linkTo="/insights/category" totalMinor={total} rows={[...byCat].map(([id, minor]) => ({ category: cats.find((k) => k.id === id) ?? { id, name: "Other", icon: "circle", colour: "gray" }, minor }))} />
      </Card>
    </div>
  );
}
