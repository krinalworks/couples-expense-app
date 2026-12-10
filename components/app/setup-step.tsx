"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { BackHeader, Screen, ScreenSkeleton } from "./screen";
import { api } from "@/lib/data";
import { useCouple, useMounted } from "@/lib/data/hooks";

/** Frame for onboarding steps: signed in, not yet in a couple (unless allowCouple). */
export function SetupStep({ step, of = 4, title, intro, back, children, footer, allowCouple }: {
  step: number; of?: number; title: string; intro?: ReactNode; back?: string; children: ReactNode; footer: ReactNode; allowCouple?: boolean;
}) {
  const mounted = useMounted();
  const router = useRouter();
  const couple = useCouple();
  useEffect(() => {
    if (!mounted) return;
    if (!api.getSession()) router.replace("/welcome");
    else if (!allowCouple && !couple.loading && couple.data) router.replace("/home");
  }, [mounted, couple.loading, couple.data, allowCouple, router]);
  if (!mounted || couple.loading || (!allowCouple && couple.data)) return <ScreenSkeleton />;
  return (
    <Screen className="flex flex-col">
      <BackHeader title="" back={back} />
      <div className="px-6">
        <div className="flex gap-1.5" role="progressbar" aria-label="Setup progress" aria-valuemin={1} aria-valuemax={of} aria-valuenow={step} aria-valuetext={`Step ${step} of ${of}`}>
          {Array.from({ length: of }, (_, i) => (
            <span key={i} className={`h-1 flex-1 rounded-pill ${i < step ? "bg-accent" : "bg-border"}`} />
          ))}
        </div>
        <h1 className="mt-6 text-2xl">{title}</h1>
        {intro && <p className="mt-2 text-muted">{intro}</p>}
      </div>
      <div className="mt-6 flex-1 px-6">{children}</div>
      <div className="sticky bottom-0 bg-bg/90 px-6 pb-[max(20px,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl">{footer}</div>
    </Screen>
  );
}
