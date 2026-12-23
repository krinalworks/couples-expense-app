"use client";

import { Mail, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BRAND } from "@/lib/brand";
import { Screen } from "@/components/app/screen";
import { Button, TextField } from "@/components/ui/primitives";
import { api } from "@/lib/data";
import { useAction } from "@/lib/data/hooks";

// S01 Welcome and sign in. Google sign-in comes with the real backend (M2 part 2b).
export default function Welcome() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const send = useAction(async (e: string) => {
    await api.sendCode(e);
    router.push("/verify");
  });
  const demo = useAction(api.seedDemo);
  return (
    <Screen className="flex flex-col px-6">
      <div className="flex flex-1 flex-col justify-center pt-16">
        <div className="mb-8 flex items-center gap-3">
          <span aria-hidden className="flex -space-x-2">
            <span className="size-8 rounded-pill border-4 border-bg" style={{ background: "var(--partner-amber-solid)" }} />
            <span className="size-8 rounded-pill border-4 border-bg" style={{ background: "var(--partner-violet-solid)" }} />
          </span>
          <span lang="hi" aria-label={BRAND.name} className="font-wordmark text-2xl font-bold text-accent-text">{BRAND.wordmark}</span>
        </div>
        <h1 className="text-display">Two of you, one clear picture.</h1>
        <p className="mt-3 text-lg text-muted">Log what you spend in seconds. You both see it straight away, and logging stays free, always.</p>
      </div>
      <form
        className="grid gap-3 pb-[max(24px,env(safe-area-inset-bottom))] pt-10"
        onSubmit={async (e) => {
          e.preventDefault();
          await send.run(email);
        }}
      >
        <TextField
          label="Email"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => { setEmail(e.target.value); send.setError(null); }}
          error={send.error ?? undefined}
        />
        <Button type="submit" size="lg" block icon={Mail} loading={send.pending} disabled={!email.trim()}>
          Continue with email
        </Button>
        <p className="text-center text-sm text-muted">First time or back again, it&apos;s the same step: we&apos;ll email you a 6-digit code.</p>
        {api.isDemo && (
          <>
            <div className="my-2 flex items-center gap-3 text-xs text-muted" aria-hidden><span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" /></div>
            <Button type="button" variant="secondary" size="lg" block icon={Sparkles} loading={demo.pending}
              onClick={async () => { await demo.run(); router.push("/home"); }}>
              Explore with sample data
            </Button>
          </>
        )}
      </form>
    </Screen>
  );
}
