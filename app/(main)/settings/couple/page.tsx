"use client";

import { useState } from "react";
import { BackHeader, Screen } from "@/components/app/screen";
import { ConfirmDialog, useToast } from "@/components/ui/overlay";
import { Banner, Button, Card, CardTitle, RadioCards, Switch, TextField } from "@/components/ui/primitives";
import { api, type Couple, type Member, type SettlePeriod, type SplitMode } from "@/lib/data";
import { useAction, useCouple } from "@/lib/data/hooks";
import { bpsFromIncomes } from "@/lib/data/split";
import { dayLabel, today } from "@/lib/dates";
import { parseAmount } from "@/lib/money";
import { PERIOD_LABEL, periodBounds } from "@/lib/period";

const filled = (v: string) => parseAmount(v.replace(/,/g, "")) !== null;

// S29 Couple settings: name, default split (from today), settle period,
// currency, private expenses, and the way out (S35).
export default function CouplePage() {
  const c = useCouple();
  if (!c.data) return null;
  return <CoupleForm couple={c.data.couple} me={c.data.me} partner={c.data.partner} />;
}

function CoupleForm({ couple, me, partner }: { couple: Couple; me: Member; partner: Member }) {
  const toast = useToast();
  const [m1, m2] = couple.members;
  const r = couple.splitRule;
  const [name, setName] = useState(couple.name ?? "");
  const [mode, setMode] = useState<SplitMode>(r.mode);
  const [pct, setPct] = useState(String(r.slot1Bps / 100));
  const [inc1, setInc1] = useState(r.slot1IncomeMinor != null ? String(r.slot1IncomeMinor / 100) : "");
  const [inc2, setInc2] = useState(r.slot2IncomeMinor != null ? String(r.slot2IncomeMinor / 100) : "");
  const [confirm, setConfirm] = useState(false);
  const i1 = parseAmount(inc1.replace(/,/g, "")) ?? 0;
  const i2 = parseAmount(inc2.replace(/,/g, "")) ?? 0;
  const p = Number(pct);
  const bps = mode === "income" ? bpsFromIncomes(i1, i2) : mode === "custom" ? Math.round(p * 100) : 5000;
  const valid = (mode !== "custom" || (pct !== "" && p >= 0 && p <= 100)) && (mode !== "income" || (filled(inc1) && filled(inc2) && i1 + i2 > 0));
  const changed = mode !== r.mode || (mode !== "equal" && mode !== "tracking_only" && bps !== r.slot1Bps);
  const tracking = r.mode === "tracking_only";
  const label = (m: Member) => (m.id === me.id ? "You" : m.name);

  const saveName = useAction(async () => { await api.updateCouple({ name }); toast({ text: "Saved", tone: "success" }); });
  const saveSplit = useAction(async () => {
    await api.setSplitRule({ mode, slot1Bps: bps, slot1IncomeMinor: mode === "income" ? i1 : undefined, slot2IncomeMinor: mode === "income" ? i2 : undefined });
    toast({ text: `Split changed. ${partner.name} can see it in Activity.`, tone: "success" });
  });
  const space = useAction((on: boolean) => api.updateCouple({ personalSpace: on }));
  const [period, setPeriod] = useState<SettlePeriod>(couple.settlePeriod);
  const [anchor, setAnchor] = useState(couple.periodAnchor ?? today());
  const periodChanged = period !== couple.settlePeriod || (period === "biweekly" && anchor !== couple.periodAnchor);
  const ends = periodBounds(period, anchor, today()).end;
  const savePeriod = useAction(async () => {
    await api.updateCouple({ settlePeriod: period, periodAnchor: period === "biweekly" ? anchor : null });
    toast({ text: "Saved", tone: "success" });
  });

  return (
    <Screen>
      <BackHeader title="You two" back="/settings" />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 px-4">
        <Card>
          <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); saveName.run(); }}>
            <TextField label="Name for the two of you (optional)" placeholder={`${m1.name} & ${m2.name}`} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
            <Button type="submit" variant="secondary" disabled={name === (couple.name ?? "")} loading={saveName.pending}>Save name</Button>
          </form>
        </Card>

        <Card className="grid gap-4">
          <CardTitle>How you split shared costs</CardTitle>
          <RadioCards label="Default split" value={mode} onChange={setMode} options={[
            { value: "equal", title: "Half each" },
            { value: "income", title: "By income" },
            { value: "custom", title: "Our own %" },
            { value: "tracking_only", title: "We pool our money", description: "No balance, nobody owes" },
          ]} />
          {mode === "income" && (
            <div className="grid grid-cols-2 gap-3">
              <TextField label={`${label(m1)} per month`} prefix="₹" inputMode="decimal" value={inc1} onChange={(e) => setInc1(e.target.value)} />
              <TextField label={`${label(m2)} per month`} prefix="₹" inputMode="decimal" value={inc2} onChange={(e) => setInc2(e.target.value)} />
              <p className="col-span-2 text-sm text-muted">Fill in both (enter 0 if one of you has no income).</p>
            </div>
          )}
          {mode === "custom" && (
            <TextField label={`${label(m1)}'s share (%)`} inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)}
              error={valid ? undefined : "Enter a number from 0 to 100."} hint={valid ? `${label(m2)}: ${100 - p}%` : undefined} />
          )}
          {mode !== "tracking_only" && valid && <p className="text-sm">{label(m1)} {bps / 100}% · {label(m2)} {(10000 - bps) / 100}%</p>}
          <p className="text-sm text-muted">Changes apply from today. Expenses you already logged keep the split they had.</p>
          {saveSplit.error && <Banner tone="danger">{saveSplit.error}</Banner>}
          <Button disabled={!changed || !valid} loading={saveSplit.pending} onClick={() => setConfirm(true)}>Change split</Button>
        </Card>

        <Card className="grid gap-4">
          <CardTitle>Settling up</CardTitle>
          <RadioCards label="Remind us to settle up" value={period} onChange={setPeriod} options={[
            { value: "monthly", title: PERIOD_LABEL.monthly, description: "On the last day of the month" },
            { value: "semi_monthly", title: PERIOD_LABEL.semi_monthly, description: "On the 15th and the last day" },
            { value: "biweekly", title: PERIOD_LABEL.biweekly, description: "Counting from a payday" },
          ]} />
          {period === "biweekly" && (
            <TextField label="A recent payday" type="date" value={anchor} max={today()} onChange={(e) => setAnchor(e.target.value)} />
          )}
          <p className="text-sm text-muted">
            {tracking ? "You pool your money, so there's nothing to settle. Reminders start if you change the split." : `If one of you owes the other, you both get a nudge at 7 pm on the last day. ${ends === today() ? "This period ends today." : `This period ends ${dayLabel(ends)}.`}`}
          </p>
          {savePeriod.error && <Banner tone="danger">{savePeriod.error}</Banner>}
          <Button variant="secondary" disabled={!periodChanged || (period === "biweekly" && !anchor)} loading={savePeriod.pending} onClick={() => savePeriod.run()}>Save</Button>
        </Card>

        <Card className="grid gap-1">
          <CardTitle>Currency</CardTitle>
          <p>Indian rupee (₹)</p>
          <p className="text-sm text-muted">Totals and balances are in rupees. Logging expenses in other currencies is coming with Premium.</p>
        </Card>

        <Card>
          <Switch label="Private expenses" description={`Let each of you keep some personal expenses to yourself. Turning this off later doesn't reveal them.`}
            checked={couple.personalSpace} onCheckedChange={(on) => space.run(on)} disabled={space.pending} />
        </Card>

      </div>
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="Change the split from today?"
        body={`${partner.name} will see this in Activity. Past expenses stay as they were.`} confirmLabel="Change split" onConfirm={() => saveSplit.run()} />
    </Screen>
  );
}
