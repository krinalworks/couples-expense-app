"use client";

import { ReceiptText, SearchX } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { Screen } from "@/components/app/screen";
import { retryPending } from "@/lib/data/offline";
import { DayHeader, ExpenseRow, FilterChip, SearchBar } from "@/components/ui/expense";
import { Sheet } from "@/components/ui/overlay";
import { Button, Card, ChipChoice, EmptyState, Segmented, Skeleton } from "@/components/ui/primitives";
import { CategoryChips } from "@/components/ui/expense";
import { api, type ListFilters } from "@/lib/data";
import { useCouple, useLive } from "@/lib/data/hooks";
import { addDays, dayLabel, monthOf, today } from "@/lib/dates";
import { byDay, expenseRow } from "@/lib/view";

type Range = "all" | "month" | "30d";

// S13 Expenses: the daily log, with S14 search and filters as a sheet.
export default function Expenses() {
  const c = useCouple();
  const [q, setQ] = useState("");
  const dq = useDeferredValue(q);
  const [scope, setScope] = useState<"all" | "shared" | "personal">("all");
  const [payer, setPayer] = useState<"" | "me" | "partner">("");
  const [cat, setCat] = useState<string | undefined>();
  const [range, setRange] = useState<Range>("all");
  const [showDeleted, setShowDeleted] = useState(false);
  const [open, setOpen] = useState(false);
  const me = c.data?.me;
  const partner = c.data?.partner;
  const filters: ListFilters = {
    q: dq || undefined, scope,
    paidBy: payer === "me" ? me?.id : payer === "partner" ? partner?.id : undefined,
    categories: cat ? [cat] : undefined,
    from: range === "month" ? `${monthOf(today())}-01` : range === "30d" ? addDays(today(), -29) : undefined,
    includeDeleted: showDeleted,
  };
  const list = useLive(() => api.listExpenses(filters), [JSON.stringify(filters)]);
  const cats = useLive(() => api.listCategories());
  if (!c.data || !me || !partner) return null;
  const count = [scope !== "all", !!payer, !!cat, range !== "all", showDeleted].filter(Boolean).length;
  const clear = () => { setScope("all"); setPayer(""); setCat(undefined); setRange("all"); setShowDeleted(false); setQ(""); };
  const catName = cats.data?.find((x) => x.id === cat)?.name;

  return (
    <Screen tabs>
      <header className="sticky top-0 z-20 grid gap-3 bg-bg/90 px-4 pb-3 pt-[max(16px,env(safe-area-inset-top))] backdrop-blur-xl">
        <h1 className="text-2xl">Expenses</h1>
        <SearchBar value={q} onChange={setQ} filterCount={count} onFilters={() => setOpen(true)} />
        {count > 0 && (
          <div className="flex flex-wrap gap-2">
            {scope !== "all" && <FilterChip label={scope === "shared" ? "Shared only" : "Personal only"} onRemove={() => setScope("all")} />}
            {payer && <FilterChip label={`Paid by ${payer === "me" ? "you" : partner.name}`} onRemove={() => setPayer("")} />}
            {catName && <FilterChip label={catName} onRemove={() => setCat(undefined)} />}
            {range !== "all" && <FilterChip label={range === "month" ? "This month" : "Last 30 days"} onRemove={() => setRange("all")} />}
            {showDeleted && <FilterChip label="Showing deleted" onRemove={() => setShowDeleted(false)} />}
          </div>
        )}
      </header>

      <div className="px-4">
        {list.loading && !list.data ? (
          <Card className="grid gap-3"><Skeleton className="h-5 w-24" /><Skeleton className="h-12" /><Skeleton className="h-12" /><Skeleton className="h-12" /></Card>
        ) : list.data && list.data.length === 0 ? (
          q || count ? (
            <EmptyState icon={SearchX} title={q ? `Nothing matches “${q}”` : "Nothing matches these filters"} body="Try fewer words, or clear the filters." action={<Button variant="secondary" onClick={clear}>Clear search and filters</Button>} />
          ) : (
            <EmptyState icon={ReceiptText} title="No expenses yet" body="Everything either of you adds shows up here, day by day." />
          )
        ) : (
          <div className="grid gap-3">
            {byDay(list.data ?? []).map((d) => (
              <Card key={d.day} className="overflow-hidden p-0" as="div">
                <DayHeader label={dayLabel(d.day)} totalMinor={d.total} />
                {d.items.map((e) => (
                  <ExpenseRow key={e.id} e={expenseRow(e, cats.data ?? [], me, partner)} href={`/expenses/${e.id}`} onRetry={() => void retryPending(e.clientId)}
                    onRestore={e.deletedAt ? () => api.restoreExpense(e.id) : undefined} />
                ))}
              </Card>
            ))}
          </div>
        )}
      </div>

      <Sheet open={open} onOpenChange={setOpen} title="Filters" footer={
        <div className="grid grid-cols-2 gap-2"><Button variant="secondary" onClick={clear}>Clear all</Button><Button onClick={() => setOpen(false)}>Show results</Button></div>
      }>
        <div className="grid gap-5">
          <Segmented label="Which expenses" value={scope} onChange={setScope}
            options={[{ value: "all", label: "All" }, { value: "shared", label: "Shared" }, { value: "personal", label: "Personal" }]} />
          <ChipChoice label="Paid by" value={payer} onChange={setPayer} options={[{ value: "me", label: "You" }, { value: "partner", label: partner.name }]} />
          <ChipChoice label="When" value={range === "all" ? "" : range} onChange={(v) => setRange((v || "all") as Range)}
            options={[{ value: "month", label: "This month" }, { value: "30d", label: "Last 30 days" }]} />
          <div>
            <p className="mb-2 text-sm font-semibold">Category</p>
            {cats.data && <CategoryChips categories={cats.data.filter((x) => !x.archived)} value={cat} onChange={(id) => setCat(id === cat ? undefined : id)} label="Category filter" />}
          </div>
          <ChipChoice label="Deleted expenses" value={showDeleted ? "yes" : ""} onChange={(v) => setShowDeleted(v === "yes")} options={[{ value: "yes", label: "Show deleted (last 30 days)" }]} />
        </div>
      </Sheet>
    </Screen>
  );
}
