"use client";

import { Pause, Play, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BackHeader, Screen } from "@/components/app/screen";
import { CategoryChips } from "@/components/ui/expense";
import { Sheet, useToast } from "@/components/ui/overlay";
import { PayerToggle } from "@/components/ui/people";
import { Banner, Button, Segmented, Switch, TextField } from "@/components/ui/primitives";
import { api, type Frequency, type Member, type RecurringRule, type Scope } from "@/lib/data";
import { useAction, useLive } from "@/lib/data/hooks";
import { dayLabel, today } from "@/lib/dates";
import { formatMoney, parseAmount } from "@/lib/money";
import { firstIndexFrom, recurrenceDate } from "@/lib/recurrence";

const amountText = (minor: number) => (minor % 100 ? (minor / 100).toFixed(2) : String(minor / 100));
const REMIND = [
  { value: "none", label: "No" },
  { value: "1", label: "1 day" },
  { value: "3", label: "3 days" },
  { value: "7", label: "A week" },
] as const;

/** S25 Add / edit a repeating cost. */
export function RecurringForm({ me, partner, editing }: { me: Member; partner: Member; editing?: RecurringRule }) {
  const router = useRouter();
  const toast = useToast();
  const cats = useLive(() => api.listCategories());
  const [amount, setAmount] = useState(editing ? amountText(editing.amountMinor) : "");
  const [title, setTitle] = useState(editing?.title ?? "");
  const [categoryId, setCategoryId] = useState<string | undefined>(editing?.categoryId);
  const [payer, setPayer] = useState<"me" | "partner">(editing && editing.paidBy !== me.id ? "partner" : "me");
  const [scope, setScope] = useState<Scope>(editing?.scope ?? "shared");
  const [frequency, setFrequency] = useState<Frequency>(editing?.frequency ?? "monthly");
  const [anchorOn, setAnchorOn] = useState(editing?.anchorOn ?? today());
  const [hasEnd, setHasEnd] = useState(!!editing?.endOn);
  const [endOn, setEndOn] = useState(editing?.endOn ?? "");
  const [remind, setRemind] = useState<string>(editing?.remindDaysBefore != null ? String(editing.remindDaysBefore) : "none");
  const [autoPost, setAutoPost] = useState(editing?.autoPost ?? true);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [tried, setTried] = useState(false);

  const minor = parseAmount(amount.replace(/,/g, "")) ?? 0;
  const chips = (cats.data ?? []).filter((c) => !c.archived || c.id === categoryId);
  const next = /^\d{4}-\d{2}-\d{2}$/.test(anchorOn)
    ? recurrenceDate(anchorOn, frequency, firstIndexFrom(anchorOn, frequency, today()))
    : null;
  const after = next ? recurrenceDate(anchorOn, frequency, firstIndexFrom(anchorOn, frequency, today()) + 1) : null;
  const payerName = payer === "me" ? "you" : partner.name;

  const save = useAction(async () => {
    setTried(true);
    if (!minor) throw new Error("Enter an amount more than zero.");
    if (!categoryId) throw new Error("Pick a category.");
    if (hasEnd && !endOn) throw new Error("Pick an end date, or turn off the end date.");
    const saved = await api.saveRecurring({
      id: editing?.id, title: title.trim() || null, amountMinor: minor, categoryId, paidBy: payer === "me" ? me.id : partner.id,
      scope, frequency, anchorOn, endOn: hasEnd ? endOn : null,
      remindDaysBefore: remind === "none" ? null : Number(remind), autoPost,
    });
    toast({ text: editing ? "Changes saved" : `Saved. Next one on ${dayLabel(saved.nextDueOn)}.`, tone: "success" });
    router.push("/plan/recurring");
  });
  const pause = useAction(async () => {
    await api.setRecurringPaused(editing!.id, !editing!.paused);
    toast({ text: editing!.paused ? "Resumed" : "Paused. Nothing is added until you resume it.", tone: "success" });
    router.push("/plan/recurring");
  });
  const remove = useAction(async () => {
    await api.deleteRecurring(editing!.id);
    toast({ text: "Deleted. Expenses it already added stay.", tone: "success" });
    router.push("/plan/recurring");
  });

  return (
    <Screen>
      <BackHeader title={editing ? "Edit repeating cost" : "New repeating cost"} back="/plan/recurring" />
      <form noValidate onSubmit={(e) => { e.preventDefault(); save.run(); }} className="grid grid-cols-[minmax(0,1fr)] gap-5 px-4 pt-2">
        {editing?.paused && <Banner tone="warning" icon={Pause}>Paused. Nothing is added while it&apos;s paused.</Banner>}

        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Amount" prefix="₹" inputMode="decimal" autoComplete="off" value={amount}
            onChange={(e) => { setAmount(e.target.value); save.setError(null); }}
            error={tried && !minor ? "Enter an amount more than zero." : undefined} />
          <TextField label="Name" placeholder="Rent, Wi-Fi, Netflix…" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>

        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm font-semibold">Category</legend>
          {cats.data ? <CategoryChips categories={chips} value={categoryId} onChange={setCategoryId} /> : <div className="h-20" aria-busy="true" />}
          {tried && !categoryId && <p className="text-sm text-danger-text">Pick a category.</p>}
        </fieldset>

        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm font-semibold">Who pays it</legend>
          <PayerToggle me={{ name: me.name, colour: me.colour }} partner={{ name: partner.name, colour: partner.colour }} value={payer} onChange={setPayer} future />
          <Segmented label="Shared or personal" className="mt-1 w-full [&>*]:flex-1" value={scope} onChange={setScope}
            options={[{ value: "shared", label: "Shared" }, { value: "personal", label: payer === "me" ? "Just mine" : `Just ${partner.name}'s` }]} />
          <p className="text-sm text-muted">
            {scope === "shared" ? "Split the way you usually split." : `Counts as ${payer === "me" ? "your" : `${partner.name}'s`} own spending, not split.`}
          </p>
        </fieldset>

        <fieldset className="grid gap-3">
          <legend className="mb-2 text-sm font-semibold">How often</legend>
          <Segmented label="How often" className="w-full [&>*]:flex-1 [&>*]:whitespace-nowrap [&>*]:px-2" value={frequency} onChange={setFrequency}
            options={[{ value: "weekly", label: "Weekly" }, { value: "fortnightly", label: "2 weeks" }, { value: "monthly", label: "Monthly" }, { value: "yearly", label: "Yearly" }]} />
          <TextField label="First date" type="date" value={anchorOn} onChange={(e) => e.target.value && setAnchorOn(e.target.value)} />
          {next && (
            <p className="text-sm text-muted" aria-live="polite">
              Next: {dayLabel(next)}{after ? `, then ${dayLabel(after)}` : ""}.
              {frequency !== "weekly" && frequency !== "fortnightly" && Number(anchorOn.slice(8, 10)) > 28 && " In shorter months it falls on the last day."}
            </p>
          )}
          <Switch label="It ends" description="A loan or a plan with a last payment" checked={hasEnd} onCheckedChange={setHasEnd} />
          {hasEnd && (
            <TextField label="Last date" type="date" min={anchorOn} value={endOn} onChange={(e) => setEndOn(e.target.value)}
              error={tried && hasEnd && !endOn ? "Pick an end date." : undefined} />
          )}
        </fieldset>

        <fieldset className="grid gap-1">
          <legend className="mb-1 text-sm font-semibold">On the day</legend>
          <Switch label="Add it automatically"
            description={autoPost ? `On the day, it's added as paid by ${payerName}.` : "On the day, you both get a nudge and add it when it's paid."}
            checked={autoPost} onCheckedChange={setAutoPost} />
          <div className="grid gap-2 pt-2">
            <span aria-hidden className="text-sm font-semibold">Remind us before</span>
            <Segmented label="Remind us before" className="w-full [&>*]:flex-1 [&>*]:whitespace-nowrap [&>*]:px-2" value={remind} onChange={setRemind} options={REMIND.map((r) => ({ ...r }))} />
          </div>
        </fieldset>

        {save.error && <p role="alert" className="text-sm text-danger-text">{save.error}</p>}
        <Button type="submit" block size="lg" loading={save.pending}>
          {editing ? "Save changes" : minor ? `Save · ${formatMoney(minor)} ${frequency === "fortnightly" ? "every 2 weeks" : frequency}` : "Save"}
        </Button>

        {editing && (
          <div className="grid grid-cols-2 gap-2 pb-4">
            <Button type="button" variant="secondary" icon={editing.paused ? Play : Pause} loading={pause.pending} onClick={() => pause.run()}>
              {editing.paused ? "Resume" : "Pause"}
            </Button>
            <Button type="button" variant="ghost" icon={Trash2} className="text-danger-text" onClick={() => setConfirmDelete(true)}>Delete</Button>
          </div>
        )}
        {(pause.error || remove.error) && <p role="alert" className="text-sm text-danger-text">{pause.error ?? remove.error}</p>}
      </form>

      <Sheet open={confirmDelete} onOpenChange={setConfirmDelete} title="Delete this repeating cost?"
        description="It stops adding new expenses. The ones it already added stay where they are."
        footer={
          <div className="grid gap-2">
            <Button block size="lg" variant="danger" loading={remove.pending} onClick={() => remove.run()}>Delete</Button>
            <Button block variant="ghost" onClick={() => setConfirmDelete(false)}>Keep it</Button>
          </div>
        }>
        <span />
      </Sheet>
    </Screen>
  );
}
