"use client";

import { Lock, NotebookPen, Search, SlidersHorizontal, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { CategoryChips, CategoryIcon, DateChips, ForSelector, type ForChoice } from "@/components/ui/expense";
import { AmountKeypad } from "@/components/ui/money";
import { Sheet, useToast } from "@/components/ui/overlay";
import { PayerToggle } from "@/components/ui/people";
import { useGoBack } from "@/lib/nav";
import { Banner, Button, Segmented, Switch, TextField } from "@/components/ui/primitives";
import { api, type Category, type Couple, type Expense, type Member, type SplitKind, type SplitParams } from "@/lib/data";
import { useAction, useLive } from "@/lib/data/hooks";
import { flash } from "@/components/app/install";
import { computeShares } from "@/lib/data/split";
import { addDays, dayLabel, today } from "@/lib/dates";
import { formatMoney, parseAmount } from "@/lib/money";

type Override = { kind: Exclude<SplitKind, "rule" | "treat" | "on_behalf" | "none">; params: SplitParams | null } | null;

function choiceOf(e: Expense): ForChoice {
  if (e.scope === "personal") return "me";
  if (e.splitKind === "treat") return "treat";
  if (e.splitKind === "on_behalf") return "partner";
  return "us";
}
const amountText = (minor: number) => (minor % 100 ? (minor / 100).toFixed(2) : String(minor / 100));

/** S09 Add / edit expense, with S10 (split) and S11 (all categories) as sheets. */
export function ExpenseForm({ couple, me, partner, editing }: { couple: Couple; me: Member; partner: Member; editing?: Expense }) {
  const router = useRouter();
  const goBack = useGoBack(editing ? `/expenses/${editing.id}` : "/home");
  const toast = useToast();
  const cats = useLive(() => api.listCategories());
  const recent = useLive(() => api.listExpenses({ from: addDays(today(), -60), limit: 300 }));
  const tracking = couple.splitRule.mode === "tracking_only";

  const [amount, setAmount] = useState(editing ? amountText(editing.amountMinor) : "");
  const [categoryId, setCategoryId] = useState<string | undefined>(editing?.categoryId);
  const [payer, setPayer] = useState<"me" | "partner">(editing && editing.paidBy !== me.id ? "partner" : "me");
  const [forWho, setForWho] = useState<ForChoice>(editing ? choiceOf(editing) : "us");
  const [isPrivate, setPrivate] = useState(editing?.isPrivate ?? false);
  const [date, setDate] = useState(editing?.spentOn ?? today());
  const [title, setTitle] = useState(editing?.title ?? "");
  const [note, setNote] = useState(editing?.note ?? "");
  const [showNote, setShowNote] = useState(!!(editing?.note || editing?.title));
  const [override, setOverride] = useState<Override>(
    editing && ["equal", "percent", "exact", "shares"].includes(editing.splitKind) ? { kind: editing.splitKind as never, params: editing.splitParams } : null,
  );
  const [splitOpen, setSplitOpen] = useState(false);
  const [allOpen, setAllOpen] = useState(false);
  const [triedSave, setTriedSave] = useState(false);
  const [picking, setPicking] = useState(false);
  const [clientId] = useState(() => crypto.randomUUID());
  const [repeat, setRepeat] = useState(false);
  const plan = useLive(() => api.features());

  const minor = parseAmount(amount) ?? 0;
  const payerMember = payer === "me" ? me : partner;
  const other = payer === "me" ? partner : me;

  // Suggested categories: most used in the last 60 days first, then the default order.
  const ordered = useMemo(() => {
    const list = (cats.data ?? []).filter((c) => !c.archived || c.id === categoryId);
    const uses = new Map<string, number>();
    (recent.data ?? []).forEach((e) => uses.set(e.categoryId, (uses.get(e.categoryId) ?? 0) + 1));
    return [...list].sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) || a.position - b.position);
  }, [cats.data, recent.data, categoryId]);
  const chips = useMemo(() => {
    const top = ordered.slice(0, 8);
    const sel = ordered.find((c) => c.id === categoryId);
    return sel && !top.includes(sel) ? [sel, ...top.slice(0, 7)] : top;
  }, [ordered, categoryId]);

  const kind: SplitKind = forWho === "me" ? "none" : forWho === "treat" ? "treat" : forWho === "partner" ? "on_behalf" : override?.kind ?? "rule";
  const params = forWho === "us" ? override?.params ?? null : null;
  let shares: ReturnType<typeof computeShares> = [];
  let splitError: string | null = null;
  const [m1, m2] = couple.members;
  try {
    shares = minor && kind !== "none" ? computeShares(minor, payerMember.id, m1.id, m2.id, kind, params, couple.splitRule) : [];
  } catch (e) {
    splitError = (e as Error).message;
  }
  const otherOwes = shares.find((s) => s.memberId === other.id)?.owedMinor ?? 0;
  const hint = tracking
    ? forWho === "me" ? "Just yours. Not in your shared total." : "Counts in your shared spending."
    : forWho === "me" ? `Just ${payer === "me" ? "yours" : `${partner.name}'s`} · nobody owes`
    : forWho === "treat" ? `${payer === "me" ? "Your" : `${partner.name}'s`} treat · nobody owes`
    : !minor ? (override ? splitSummary(override, me, partner) : "Split by your usual rule")
    : `${payer === "me" ? `${other.name} owes you` : `You owe ${payerMember.name}`} ${formatMoney(otherOwes)}`;

  // Repeat makes a monthly repeating cost starting from this one. It uses the usual
  // split, so it's offered only where that's what this expense uses.
  const canRepeat = !editing && !!plan.data?.features.includes("recurring")
    && ((forWho === "us" && !override) || (forWho === "me" && !isPrivate));
  const repeating = canRepeat && repeat;

  const save = useAction(async () => {
    const saved = await api.saveExpense({
      id: editing?.id, version: editing?.version, clientId: editing?.clientId ?? clientId,
      amountMinor: minor, categoryId: categoryId!, paidBy: payerMember.id, spentOn: date,
      scope: forWho === "me" ? "personal" : "shared", isPrivate: forWho === "me" && isPrivate,
      splitKind: kind === "none" ? undefined : kind, splitParams: params, title: title || null, note: note || null,
    });
    const cat = cats.data?.find((c) => c.id === saved.categoryId);
    if (saved.sync === "waiting" && !editing) {
      // Offline: the way back to Home reloads the page from the phone, so the message goes with it.
      flash({ text: `Saved on this phone · ${formatMoney(saved.amountMinor)}. It syncs when you're back online.`, undoDeleteId: saved.id });
      // A full load on purpose: offline, it comes straight from the service worker.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/home");
      return;
    }
    let repeatNote = "";
    if (repeating) {
      try {
        const r = await api.saveRecurring({
          title: title || null, amountMinor: saved.amountMinor, categoryId: saved.categoryId, paidBy: saved.paidBy,
          scope: saved.scope, frequency: "monthly", anchorOn: saved.spentOn, endOn: null, remindDaysBefore: null, autoPost: true, skipFirst: true,
        });
        repeatNote = ` · repeats ${dayLabel(r.nextDueOn)}`;
      } catch (e) {
        repeatNote = `. The repeat wasn't set: ${(e as Error).message}`;
      }
    }
    toast({
      text: editing ? "Changes saved" : `Saved ${formatMoney(saved.amountMinor)} · ${cat?.name ?? ""}${repeatNote}`,
      tone: "success",
      undo: editing ? undefined : () => { api.deleteExpense(saved.id); },
    });
    if (editing) goBack(); else router.push("/home");
  });

  const valid = minor > 0 && !!categoryId && !splitError;
  const submit = () => { setTriedSave(true); if (valid) save.run(); };
  const dateChoice = date === today() ? "today" : date === addDays(today(), -1) ? "yesterday" : "custom";

  return (
    <form className="flex min-h-dvh flex-col" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <header className="flex items-center justify-between px-2 pt-[max(8px,env(safe-area-inset-top))]">
        <button type="button" onClick={goBack} className="grid size-11 place-items-center rounded-pill hover:bg-surface-2" aria-label="Close">
          <X aria-hidden className="size-6" />
        </button>
        <h1 className="text-lg">{editing ? "Edit expense" : "Add expense"}</h1>
        <span className="size-11" />
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 px-4 pb-4">
        <AmountKeypad value={amount} onChange={(v) => { setAmount(v); save.setError(null); }} />
        {triedSave && !minor && <p role="alert" className="-mt-3 text-center text-sm text-danger-text">Enter an amount more than zero.</p>}

        <div>
          <div className="mb-2 flex items-center justify-between">
            <p id="cat-label" className="text-sm font-semibold">Category</p>
            <Button type="button" variant="ghost" size="sm" icon={Search} onClick={() => setAllOpen(true)}>All</Button>
          </div>
          {cats.data ? (
            <CategoryChips categories={chips} value={categoryId} onChange={setCategoryId} label="Category" />
          ) : (
            <div className="h-10 animate-pulse rounded-pill bg-surface-2" />
          )}
          {triedSave && !categoryId && <p role="alert" className="mt-2 text-sm text-danger-text">Pick a category.</p>}
        </div>

        <div>
          <p className="mb-2 text-sm font-semibold">Paid by</p>
          <PayerToggle me={{ name: me.name, colour: me.colour }} partner={{ name: partner.name, colour: partner.colour }} value={payer} onChange={setPayer} />
        </div>

        <div>
          <p className="mb-2 text-sm font-semibold">For</p>
          <ForSelector value={forWho} onChange={setForWho} partner={{ name: partner.name, colour: partner.colour }} amountMinor={minor} partnerShareMinor={otherOwes} hint={hint} tracking={tracking} />
          {forWho === "us" && !tracking && (
            <Button type="button" variant="ghost" size="sm" className="mt-1 -ml-3" icon={SlidersHorizontal} onClick={() => setSplitOpen(true)}>
              {override ? `Split: ${splitSummary(override, me, partner)}` : "Change the split for this one"}
            </Button>
          )}
          {forWho === "me" && couple.personalSpace && (
            <div className="mt-3"><Switch label="Private" description={`${partner.name} won't see this one.`} checked={isPrivate} onCheckedChange={setPrivate} /></div>
          )}
          {splitError && <p role="alert" className="mt-2 text-sm text-danger-text">{splitError}</p>}
        </div>

        <div>
          <p className="mb-2 text-sm font-semibold">When</p>
          <DateChips
            value={dateChoice}
            custom={dateChoice === "custom" ? dayLabel(date) : undefined}
            onChange={(v) => {
              if (v === "today") setDate(today());
              else if (v === "yesterday") setDate(addDays(today(), -1));
              else setPicking(true);
            }}
          />
          {(picking || dateChoice === "custom") && (
            <label className="mt-3 flex items-center gap-3 text-sm">
              <span className="font-semibold">Date</span>
              <input type="date" max={today()} value={date} autoFocus={picking} onChange={(e) => e.target.value && setDate(e.target.value)}
                className="h-11 rounded-md border border-border-input bg-surface px-3 text-base" />
            </label>
          )}
        </div>

        {canRepeat && (
          <div className="-my-2">
            <Switch label="Repeat every month" description={repeat ? `Added again on the ${ordinal(Number(date.slice(8, 10)))} of each month. Change it in Plan.` : "For rent, bills and subscriptions."}
              checked={repeat} onCheckedChange={setRepeat} />
          </div>
        )}

        {showNote ? (
          <div className="grid gap-3">
            <TextField label="Name (optional)" placeholder={cats.data?.find((c) => c.id === categoryId)?.name ?? "What was it?"} maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
            <TextField label="Note (optional)" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        ) : (
          <Button type="button" variant="ghost" size="sm" className="-ml-3 justify-self-start" icon={NotebookPen} onClick={() => setShowNote(true)}>Add a name or note</Button>
        )}
        {save.error && <Banner tone="danger">{save.error}</Banner>}
      </div>

      <div className="sticky bottom-0 mt-auto bg-bg/90 px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl">
        <Button type="submit" size="lg" block loading={save.pending}>
          {forWho === "me" && isPrivate ? <><Lock aria-hidden className="size-4" /> Save privately</> : editing ? "Save changes" : "Save"}
        </Button>
      </div>

      <AllCategories open={allOpen} onOpenChange={setAllOpen} categories={ordered} value={categoryId} onPick={(id) => { setCategoryId(id); setAllOpen(false); }} />
      <SplitEditor open={splitOpen} onOpenChange={setSplitOpen} amountMinor={minor} me={me} couple={couple} payer={payerMember} value={override}
        onSave={(o) => { setOverride(o); setSplitOpen(false); }} />
    </form>
  );
}

function ordinal(n: number) {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th";
  return `${n}${s}`;
}

function splitSummary(o: NonNullable<Override>, me: Member, partner: Member) {
  const mine = me.slot === 1;
  const p = o.params ?? {};
  if (o.kind === "equal") return "half each";
  if (o.kind === "percent") {
    const s1 = (p.slot1Bps ?? 5000) / 100;
    return `${mine ? "you" : partner.name} ${s1}% · ${mine ? partner.name : "you"} ${100 - s1}%`;
  }
  if (o.kind === "shares") return `${p.slot1Shares} : ${p.slot2Shares} shares`;
  return "exact amounts";
}

/* ------------------------------------------------------- S11 category picker */

function AllCategories({ open, onOpenChange, categories, value, onPick }: {
  open: boolean; onOpenChange: (o: boolean) => void; categories: Category[]; value?: string; onPick: (id: string) => void;
}) {
  const [q, setQ] = useState("");
  const list = categories.filter((c) => !c.archived && c.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="All categories" tall>
      <div className="sticky top-0 z-10 bg-surface pb-3">
        <TextField label="Search categories" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
      </div>
      {list.length ? (
        <ul className="grid grid-cols-3 gap-2">
          {list.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onPick(c.id)} aria-pressed={c.id === value}
                className="flex w-full flex-col items-center gap-1.5 rounded-md p-2 text-center text-xs font-semibold hover:bg-surface-2 aria-pressed:bg-accent-soft aria-pressed:text-on-accent-soft">
                <CategoryIcon category={c} />
                <span className="line-clamp-2">{c.name}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-8 text-center text-sm text-muted">No category called “{q}”. Use Other for now. Custom categories arrive with Settings.</p>
      )}
    </Sheet>
  );
}

/* --------------------------------------------------------- S10 split editor */

function SplitEditor({ open, onOpenChange, amountMinor, me, couple, payer, value, onSave }: {
  open: boolean; onOpenChange: (o: boolean) => void; amountMinor: number; me: Member; couple: Couple; payer: Member;
  value: Override; onSave: (o: Override) => void;
}) {
  const [m1, m2] = couple.members;
  const [mode, setMode] = useState<"equal" | "percent" | "exact" | "shares">(value?.kind ?? "equal");
  const [p1, setP1] = useState(String((value?.params?.slot1Bps ?? couple.splitRule.slot1Bps) / 100));
  const [e1, setE1] = useState(value?.params?.slot1OwedMinor != null ? amountText(value.params.slot1OwedMinor) : "");
  const [s1, setS1] = useState(String(value?.params?.slot1Shares ?? 1));
  const [s2, setS2] = useState(String(value?.params?.slot2Shares ?? 1));
  const label = (m: Member) => (m.id === me.id ? "You" : m.name);

  let params: SplitParams | null = null;
  let error: string | null = null;
  if (mode === "percent") {
    const n = Number(p1);
    if (p1 === "" || isNaN(n) || n < 0 || n > 100) error = "Enter a percentage from 0 to 100.";
    else params = { slot1Bps: Math.round(n * 100) };
  } else if (mode === "exact") {
    const v = parseAmount(e1.replace(/,/g, ""));
    if (v === null) error = "Enter an amount.";
    else if (v > amountMinor) error = `That's more than the total of ${formatMoney(amountMinor)}.`;
    else params = { slot1OwedMinor: v };
  } else if (mode === "shares") {
    const a = Number(s1), b = Number(s2);
    if (!(a >= 0 && b >= 0 && a + b > 0)) error = "Shares must be zero or more, and not both zero.";
    else params = { slot1Shares: a, slot2Shares: b };
  }
  let preview: ReturnType<typeof computeShares> = [];
  if (!error && amountMinor) {
    try { preview = computeShares(amountMinor, payer.id, m1.id, m2.id, mode, params, couple.splitRule); } catch (e) { error = (e as Error).message; }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Split this expense" description="Only this one. Your usual split stays the same."
      footer={
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="secondary" onClick={() => onSave(null)}>Use usual split</Button>
          <Button type="button" disabled={!!error} onClick={() => onSave({ kind: mode, params })}>Done</Button>
        </div>
      }>
      <div className="grid gap-4">
        <Segmented label="Split by" value={mode} onChange={setMode}
          options={[{ value: "equal", label: "Equal" }, { value: "percent", label: "%" }, { value: "exact", label: "Amount" }, { value: "shares", label: "Shares" }]} />
        {mode === "percent" && (
          <TextField label={`${label(m1)} (%)`} inputMode="decimal" value={p1} onChange={(e) => setP1(e.target.value)}
            hint={error ? undefined : `${label(m2)} gets the other ${100 - Number(p1)}%.`} error={error ?? undefined} />
        )}
        {mode === "exact" && (
          <TextField label={`${label(m1)}'s part`} prefix="₹" inputMode="decimal" value={e1} onChange={(e) => setE1(e.target.value)}
            hint={error ? undefined : `${label(m2)}'s part is the rest.`} error={error ?? undefined} />
        )}
        {mode === "shares" && (
          <div className="grid grid-cols-2 gap-3">
            <TextField label={`${label(m1)} shares`} inputMode="numeric" value={s1} onChange={(e) => setS1(e.target.value)} />
            <TextField label={`${label(m2)} shares`} inputMode="numeric" value={s2} onChange={(e) => setS2(e.target.value)} />
            {error && <p role="alert" className="col-span-2 text-sm text-danger-text">{error}</p>}
          </div>
        )}
        {amountMinor > 0 && !error && (
          <div aria-live="polite" className="rounded-md bg-surface-2 p-3 text-sm">
            {preview.map((s) => {
              const m = s.memberId === m1.id ? m1 : m2;
              return (
                <p key={s.memberId} className="flex justify-between py-0.5"><span>{label(m)}&apos;s share</span><span className="font-semibold tabular">{formatMoney(s.owedMinor)}</span></p>
              );
            })}
            <p className="mt-1 text-xs text-muted">Any leftover paisa goes to whoever paid.</p>
          </div>
        )}
        {!amountMinor && <p className="text-sm text-muted">Enter the amount first to see each share.</p>}
      </div>
    </Sheet>
  );
}

