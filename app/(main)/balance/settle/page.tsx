"use client";

import { CircleCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BackHeader, Screen } from "@/components/app/screen";
import { Money } from "@/components/ui/money";
import { useToast } from "@/components/ui/overlay";
import { Avatar } from "@/components/ui/people";
import { Banner, Button, ChipChoice, EmptyState, RadioCards, TextField } from "@/components/ui/primitives";
import { api, type SettleMethod } from "@/lib/data";
import { useAction, useCouple, useLive } from "@/lib/data/hooks";
import { formatMoney, parseAmount } from "@/lib/money";
import { today } from "@/lib/dates";
import { person } from "@/lib/view";

// S16 Settle up: record a payment between partners.
export default function Settle() {
  const router = useRouter();
  const toast = useToast();
  const c = useCouple();
  const bal = useLive(() => api.memberBalances());
  const [which, setWhich] = useState<"all" | "other">("all");
  const [other, setOther] = useState("");
  const [method, setMethod] = useState<SettleMethod | "">("upi");
  const [note, setNote] = useState("");
  const [settledOn, setSettledOn] = useState(() => today());
  const [clientId] = useState(() => crypto.randomUUID());
  const record = useAction(async (from: string, to: string, amountMinor: number) => {
    await api.recordSettlement({ clientId, from, to, amountMinor, method: method || "other", settledOn, note });
    toast({ text: `Recorded ${formatMoney(amountMinor)}`, tone: "success" });
    router.replace("/balance");
  });
  if (!c.data || !bal.data) return null;
  const { me, partner } = c.data;
  const net = bal.data.find((b) => b.memberId === me.id)?.netMinor ?? 0;
  if (net === 0) {
    return (
      <Screen>
        <BackHeader title="Settle up" back="/balance" />
        <div className="px-4 pt-10"><EmptyState icon={CircleCheck} title="You're square" body="Nobody owes anything right now." /></div>
      </Screen>
    );
  }
  const payer = net > 0 ? partner : me;
  const payee = net > 0 ? me : partner;
  const full = Math.abs(net);
  const otherMinor = parseAmount(other.replace(/,/g, "")) ?? 0;
  const amount = which === "all" ? full : otherMinor;
  const tooMuch = which === "other" && otherMinor > full;
  return (
    <Screen>
      <BackHeader title="Settle up" back="/balance" />
      <form className="grid grid-cols-[minmax(0,1fr)] gap-5 px-4" onSubmit={(e) => { e.preventDefault(); if (amount > 0 && !tooMuch) record.run(payer.id, payee.id, amount); }}>
        <div className="flex items-center justify-center gap-3 pt-4">
          <Avatar person={person(payer)} size={56} />
          <span aria-hidden className="text-2xl text-muted">→</span>
          <Avatar person={person(payee)} size={56} />
        </div>
        <p className="text-center text-lg">{payer.id === me.id ? `You pay ${partner.name}` : `${partner.name} pays you`}</p>
        <RadioCards label="How much" value={which} onChange={setWhich} options={[
          { value: "all", title: "Everything", description: "Brings you back to zero", trailing: <Money minor={full} /> },
          { value: "other", title: "Part of it", description: "Any amount up to the total" },
        ]} />
        {which === "other" && (
          <TextField label="Amount" prefix="₹" inputMode="decimal" value={other} onChange={(e) => setOther(e.target.value)} autoFocus
            error={tooMuch ? `That's more than the ${formatMoney(full)} owed.` : undefined} />
        )}
        <ChipChoice label="Paid with" value={method} onChange={setMethod} options={[
          { value: "upi", label: "UPI" }, { value: "cash", label: "Cash" }, { value: "bank", label: "Bank transfer" }, { value: "other", label: "Other" },
        ]} />
        <TextField label="When" type="date" value={settledOn} max={today()} required onChange={(e) => setSettledOn(e.target.value)}
          error={settledOn > today() ? "Pick today or an earlier day." : undefined} />
        <TextField label="Note (optional)" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        <Banner>This records a payment you made outside the app. Paying straight from here with a UPI app arrives with profiles (UPI IDs).</Banner>
        {record.error && <Banner tone="danger">{record.error}</Banner>}
        <Button type="submit" size="lg" block loading={record.pending} disabled={amount <= 0 || tooMuch || !settledOn || settledOn > today()}>
          Record {amount > 0 ? formatMoney(amount) : "payment"}
        </Button>
      </form>
    </Screen>
  );
}
