"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BackHeader, Screen } from "@/components/app/screen";
import { Banner, Button } from "@/components/ui/primitives";
import { OtpInput } from "@/components/ui/setup";
import { api } from "@/lib/data";
import { useAction, useMounted } from "@/lib/data/hooks";

// S02 Verify code.
export default function Verify() {
  const router = useRouter();
  const mounted = useMounted();
  const email = mounted ? api.pendingEmail() : null;
  const [code, setCode] = useState("");
  const [left, setLeft] = useState(30);
  const [used, setUsed] = useState<string | null>(null);
  const verify = useAction(async (c: string) => {
    setUsed(email);
    await api.verifyCode(email!, c);
    const mine = await api.myCouple();
    const joining = sessionStorage.getItem("couples-join");
    router.replace(mine ? "/home" : joining ? `/join?t=${encodeURIComponent(joining)}` : "/setup/profile");
  });
  const resend = useAction(api.sendCode);

  useEffect(() => {
    if (mounted && !email && !used) router.replace("/welcome");
  }, [mounted, email, used, router]);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((l) => l - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  const shown = email ?? used;
  if (!shown) return null;
  return (
    <Screen className="px-6">
      <BackHeader title="" back="/welcome" />
      <h1 className="mt-4 text-2xl">Check your email</h1>
      <p className="mt-2 text-muted">Enter the code we sent. It works for 10 minutes.</p>
      {api.isDemo && (
        <div className="mt-6">
          <Banner>Demo mode: no email is sent. The code is 123456.</Banner>
        </div>
      )}
      <form
        className="mt-6 grid gap-4"
        onSubmit={(e) => { e.preventDefault(); if (code.length === 6) verify.run(code); }}
      >
        <OtpInput
          value={code}
          email={shown}
          error={verify.error ?? undefined}
          onChange={(v) => {
            setCode(v);
            verify.setError(null);
            if (v.length === 6) verify.run(v);
          }}
        />
        <Button type="submit" size="lg" block loading={verify.pending} disabled={code.length < 6}>Continue</Button>
      </form>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-2 text-sm">
        <Button variant="ghost" size="sm" disabled={left > 0 || resend.pending} onClick={async () => { await resend.run(shown); setLeft(30); setCode(""); }}>
          {left > 0 ? `Send a new code in ${left}s` : "Send a new code"}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => router.replace("/welcome")}>Use a different email</Button>
      </div>
    </Screen>
  );
}
