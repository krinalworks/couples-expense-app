"use client";

import { Check, Copy, Crown, MessageCircle, Share2 } from "lucide-react";
import { useId, useState } from "react";
import { cn } from "@/lib/cn";
import { Button, RadioCards } from "./primitives";

/* --------------------------------------------------------------- OTP input */

// One real input (so paste and SMS autofill work), drawn as six boxes.
export function OtpInput({ value, onChange, email, error }: {
  value: string; onChange: (v: string) => void; email: string; error?: string;
}) {
  const id = useId();
  const [focused, setFocused] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm text-muted">6-digit code sent to <span className="font-semibold text-fg">{email}</span></label>
      <div className={cn("relative", error && "animate-shake")}>
        <input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-e` : undefined}
          className="absolute inset-0 z-10 w-full cursor-text opacity-0"
        />
        <div aria-hidden className="grid grid-cols-6 gap-2">
          {Array.from({ length: 6 }, (_, i) => {
            const active = focused && i === Math.min(value.length, 5);
            return (
              <div
                key={i}
                className={cn(
                  "grid h-14 place-items-center rounded-md border bg-surface text-2xl font-semibold tabular transition-colors",
                  error ? "border-danger" : active ? "border-accent ring-2 ring-accent/25" : "border-border-input",
                )}
              >
                {value[i] ?? ""}
              </div>
            );
          })}
        </div>
      </div>
      {error && <p id={`${id}-e`} className="mt-2 text-sm text-danger-text">{error}</p>}
    </div>
  );
}

/* -------------------------------------------------------------- Share card */

export function ShareCard({ code, link, partnerName, expired, message, onRenew, renewing }: {
  code: string; link: string; partnerName: string; expired?: boolean; message?: string; onRenew?: () => void; renewing?: boolean;
}) {
  const text = message ?? link;
  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ text }); } catch { /* closed */ }
    } else {
      navigator.clipboard?.writeText(text).catch(() => {});
    }
  };
  const [copied, setCopied] = useState(false);
  const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  if (expired) {
    return (
      <div className="rounded-lg bg-surface p-4 text-center shadow-card">
        <p className="text-base font-semibold">This invite expired</p>
        <p className="mt-1 text-sm text-muted">Invites last 7 days.</p>
        <Button className="mt-4" variant="secondary" onClick={onRenew} loading={renewing}>Make a new invite</Button>
      </div>
    );
  }
  return (
    <div className="rounded-lg bg-surface p-4 shadow-card">
      <p className="text-sm text-muted">Or {partnerName} can enter this code</p>
      <p aria-label={`Code: ${code.split("").join(" ")}`} className="mt-1 text-2xl tracking-[0.2em] tabular">{spaced}</p>
      <div className="mt-4 grid gap-2">
        <Button block size="lg" icon={MessageCircle} onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener")}>Send on WhatsApp</Button>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" icon={Share2} onClick={share}>Share</Button>
          <Button
            variant="secondary"
            icon={copied ? Check : Copy}
            onClick={() => { navigator.clipboard?.writeText(link).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
          >
            <span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ Paywall card */

export function PaywallCard({ trialDays = 14, processing, error, onSubscribe }: {
  trialDays?: number; processing?: boolean; error?: string; onSubscribe?: (plan: "monthly" | "yearly") => void;
}) {
  const [plan, setPlan] = useState<"monthly" | "yearly">("yearly");
  const features = ["Yearly reports", "Budgets for each category", "Shared goals", "Repeating bills and reminders", "Receipt photos", "Other currencies", "Filtered exports"];
  return (
    <div className="rounded-lg bg-surface p-4 shadow-card">
      <div className="flex items-center gap-2">
        <Crown aria-hidden className="size-5 text-accent-text" />
        <h3 className="text-lg">Premium for both of you</h3>
      </div>
      <p className="mt-1 text-sm text-muted">One plan covers you and your partner, on every device.</p>
      <ul className="mt-4 grid gap-2">
        {features.map((f) => (
          <li key={f} className="flex items-center gap-2 text-sm"><Check aria-hidden className="size-4 text-success-text" strokeWidth={3} />{f}</li>
        ))}
      </ul>
      <div className="mt-4">
        <RadioCards
          label="Plan"
          value={plan}
          onChange={setPlan}
          options={[
            { value: "yearly", title: "Yearly", description: "2 months free", trailing: <span className="text-base font-semibold tabular">₹—/yr</span> },
            { value: "monthly", title: "Monthly", trailing: <span className="text-base font-semibold tabular">₹—/mo</span> },
          ]}
        />
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-danger-text">{error}</p>}
      <Button className="mt-4" block size="lg" loading={processing} onClick={() => onSubscribe?.(plan)}>
        Start {trialDays}-day free trial
      </Button>
      <p className="mt-2 text-center text-xs text-muted">Pay with UPI AutoPay or a card. Cancel any time. Prices are set in /replica-launch.</p>
    </div>
  );
}
