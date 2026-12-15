"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { SetupStep } from "@/components/app/setup-step";
import { useToast } from "@/components/ui/overlay";
import { Banner, Button, RadioCards, TextField } from "@/components/ui/primitives";
import { api, type SplitMode } from "@/lib/data";
import { useAction } from "@/lib/data/hooks";
import { bpsFromIncomes } from "@/lib/data/split";
import { parseAmount } from "@/lib/money";
import { dataUrlToBlob } from "@/lib/photo";
import { clearDraft, readDraft } from "@/lib/setup";

const filled = (v: string) => parseAmount(v.replace(/,/g, "")) !== null;

// S05 How you split.
export default function Split() {
  const router = useRouter();
  const toast = useToast();
  const [draft] = useState(() => (typeof window === "undefined" ? {} : readDraft()));
  const a = draft.me?.name ?? "You";
  const b = draft.partner?.name ?? "Partner";
  const [mode, setMode] = useState<SplitMode>("equal");
  const [inc1, setInc1] = useState("");
  const [inc2, setInc2] = useState("");
  const [pct, setPct] = useState("50");
  const i1 = parseAmount(inc1.replace(/,/g, "")) ?? 0;
  const i2 = parseAmount(inc2.replace(/,/g, "")) ?? 0;
  const pctNum = Number(pct);
  const pctOk = /^\d{1,3}$/.test(pct) && pctNum >= 0 && pctNum <= 100;
  const bps = mode === "income" ? bpsFromIncomes(i1, i2) : mode === "custom" ? (pctOk ? pctNum * 100 : null) : 5000;
  // Both incomes must be filled in (0 is fine for one of you), so a forgotten box never means 100%.
  const incomeOk = mode !== "income" || (filled(inc1) && filled(inc2) && i1 + i2 > 0);
  const valid = bps !== null && incomeOk;

  const [leaving, setLeaving] = useState(false);
  const create = useAction(async () => {
    if (!draft.me || !draft.partner) { router.replace("/setup/profile"); return; }
    setLeaving(true);
    await api.createCouple({
      me: draft.me, partner: draft.partner,
      split: { mode, slot1Bps: bps ?? 5000, slot1IncomeMinor: mode === "income" ? i1 : undefined, slot2IncomeMinor: mode === "income" ? i2 : undefined },
    });
    if (draft.me.photo) {
      // A photo that fails to upload shouldn't stop setup: it can be added in Profile.
      try {
        const c = await api.myCouple();
        if (c) await api.setMemberPhoto(c.me.id, await dataUrlToBlob(draft.me.photo));
      } catch {
        toast({ text: "Your photo didn't upload. You can add it in Profile.", tone: "error" });
      }
    }
    clearDraft();
    router.replace("/setup/invite");
  });

  return (
    <SetupStep step={3} allowCouple={leaving} title="How do you share costs?" intro="This is the default for shared expenses. You can change any single expense, and this rule later." back="/setup/partner"
      footer={<Button size="lg" block disabled={!valid} loading={create.pending} onClick={() => create.run()}>Next</Button>}>
      <div className="grid gap-4">
        <RadioCards
          label="Default split"
          value={mode}
          onChange={setMode}
          options={[
            { value: "equal", title: "Half each", description: "The simplest. Most couples start here." },
            { value: "income", title: "By income", description: "Each of you puts in according to what you earn." },
            { value: "custom", title: "Our own %", description: "Pick any split, like 60 / 40." },
            { value: "tracking_only", title: "We pool our money", description: "Just track spending together. No balance, nobody owes." },
          ]}
        />
        {mode === "income" && (
          <div className="grid grid-cols-2 gap-3">
            <TextField label={`${a}'s monthly income`} prefix="₹" inputMode="decimal" value={inc1} onChange={(e) => setInc1(e.target.value)} />
            <TextField label={`${b}'s monthly income`} prefix="₹" inputMode="decimal" value={inc2} onChange={(e) => setInc2(e.target.value)} />
            <p className="col-span-2 text-sm text-muted">Fill in both (enter 0 if one of you has no income). Only used to work out the percentages. Your partner sees it.</p>
          </div>
        )}
        {mode === "custom" && (
          <TextField label={`${a}'s share`} inputMode="numeric" value={pct} maxLength={3} onChange={(e) => setPct(e.target.value.replace(/\D/g, ""))}
            error={pctOk ? undefined : "Enter a number from 0 to 100."} hint={pctOk ? `${b} pays the other ${100 - pctNum}%.` : undefined} />
        )}
        {mode !== "tracking_only" && valid && (
          <div aria-live="polite" className="rounded-lg bg-surface p-4 shadow-card">
            <p className="text-sm text-muted">On a ₹1,000 shared expense</p>
            <p className="mt-1 text-lg">{a} {((bps ?? 5000) / 100).toFixed(0)}% · {b} {((10000 - (bps ?? 5000)) / 100).toFixed(0)}%</p>
          </div>
        )}
        {create.error && <Banner tone="danger">{create.error}</Banner>}
      </div>
    </SetupStep>
  );
}
