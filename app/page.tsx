"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ScreenSkeleton } from "@/components/app/screen";
import { api } from "@/lib/data";
import { useCouple, useMounted } from "@/lib/data/hooks";

// Sends you to the right first screen.
export default function Start() {
  const mounted = useMounted();
  const router = useRouter();
  const couple = useCouple();
  useEffect(() => {
    if (!mounted || couple.loading) return;
    if (!api.getSession()) router.replace("/welcome");
    else router.replace(couple.data ? "/home" : "/setup/profile");
  }, [mounted, couple.loading, couple.data, router]);
  return <ScreenSkeleton />;
}
