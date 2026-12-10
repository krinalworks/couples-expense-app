"use client";

import { Check, Crown } from "lucide-react";
import { useState } from "react";
import { BackHeader, Screen, ScreenSkeleton } from "@/components/app/screen";
import { ConfirmDialog, useToast } from "@/components/ui/overlay";
import { Banner, Button, Card, CardTitle } from "@/components/ui/primitives";
import { api } from "@/lib/data";
import { useAction, useLive } from "@/lib/data/hooks";

const free = ["Unlimited expenses, both of you", "Balance and settling up", "Monthly insights and who paid what", "One monthly budget with alerts", "Download all your data"];
const premium = ["Yearly reports", "Budgets per category", "Savings goals", "Repeating expenses and bill reminders", "Other currencies", "Receipt photos", "Filtered exports"];

const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

declare global {
  interface Window { Razorpay?: new (o: Record<string, unknown>) => { open(): void } }
}
function loadCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Couldn't open the payment window. Check your connection."));
    document.head.appendChild(s);
  });
}
async function post(path: string, body: unknown) {
  const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error ?? "Something went wrong. Try again.");
  return data;
}

// S33 Plans: one Premium plan covers both partners, whoever pays.
export function Plans() {
  const toast = useToast();
  const info = useLive(() => api.features());
  const [confirm, setConfirm] = useState(false);
  const priceMonthly = process.env.NEXT_PUBLIC_PRICE_MONTHLY;
  const priceYearly = process.env.NEXT_PUBLIC_PRICE_YEARLY;

  const upgrade = useAction(async (plan: "monthly" | "yearly") => {
    if (api.isDemo) throw new Error("Payments work once the app is connected to its backend.");
    const { subscriptionId, keyId } = await post("/api/billing/checkout", { plan });
    await loadCheckout();
    new window.Razorpay!({
      key: keyId, subscription_id: subscriptionId, name: "Premium for both of you",
      description: plan === "yearly" ? "Yearly" : "Monthly",
      theme: { color: getComputedStyle(document.documentElement).getPropertyValue("--color-accent").trim() || undefined },
      handler: () => toast({ text: "Payment received. Premium turns on in a moment.", tone: "success" }),
    }).open();
  });
  const cancel = useAction(async () => {
    await post("/api/billing/cancel", {});
    toast({ text: "Cancelled. You keep Premium until the end of the period you paid for.", tone: "success" });
  });

  if (info.loading || !info.data) return <ScreenSkeleton />;
  const p = info.data;
  const sub = p.subscription;
  const paying = sub && ["active", "authenticated", "pending"].includes(sub.status);

  return (
    <Screen>
      <BackHeader title="Plans" back="/settings" />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 px-4 pb-8">
        <Card className="grid gap-1">
          <p className="text-sm text-muted">Your plan</p>
          <p className="flex items-center gap-2 text-2xl font-semibold">
            {p.plan === "premium" && <Crown aria-hidden className="size-5 text-accent" />}
            {p.plan === "premium" ? "Premium" : "Free"}
          </p>
          {p.trialEndsAt && !paying && <p className="text-sm text-muted">Free Premium trial until {day(p.trialEndsAt)}.</p>}
          {paying && sub.currentPeriodEnd && <p className="text-sm text-muted">Renews {day(sub.currentPeriodEnd)}. Covers both of you.</p>}
          {sub?.status === "cancelled" && sub.currentPeriodEnd && new Date(sub.currentPeriodEnd) > new Date() && (
            <p className="text-sm text-muted">Cancelled. Premium stays on until {day(sub.currentPeriodEnd)}.</p>
          )}
          {sub?.status === "halted" && <Banner tone="warning">The last payment didn&apos;t go through. Update your UPI or card in the Razorpay email to keep Premium.</Banner>}
        </Card>

        <Card className="grid gap-2">
          <CardTitle>Free, always</CardTitle>
          {free.map((f) => <p key={f} className="flex items-start gap-2 text-sm"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />{f}</p>)}
        </Card>

        <Card className="grid gap-2">
          <CardTitle>Premium adds</CardTitle>
          {premium.map((f) => <p key={f} className="flex items-start gap-2 text-sm"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-accent" />{f}</p>)}
          <p className="mt-1 text-sm text-muted">One subscription for the two of you. Pay by UPI AutoPay or card. Cancel any time in one tap.</p>
          {!paying && (
            <div className="mt-2 grid gap-2">
              <Button loading={upgrade.pending} onClick={() => upgrade.run("yearly")}>Go yearly{priceYearly ? ` · ${priceYearly}` : ""}</Button>
              <Button variant="secondary" loading={upgrade.pending} onClick={() => upgrade.run("monthly")}>Go monthly{priceMonthly ? ` · ${priceMonthly}` : ""}</Button>
            </div>
          )}
          {upgrade.error && <Banner tone="danger">{upgrade.error}</Banner>}
          {paying && <Button variant="secondary" loading={cancel.pending} onClick={() => setConfirm(true)}>Cancel Premium</Button>}
          {cancel.error && <Banner tone="danger">{cancel.error}</Banner>}
        </Card>
      </div>
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="Cancel Premium?" confirmLabel="Cancel Premium"
        body="You keep Premium until the end of the period you've paid for, then go back to Free. Nothing you've logged is lost."
        onConfirm={() => { setConfirm(false); cancel.run(); }} />
    </Screen>
  );
}
