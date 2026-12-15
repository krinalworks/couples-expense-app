"use client";

import { SearchX } from "lucide-react";
import { useParams } from "next/navigation";
import { useState } from "react";
import { RecurringForm } from "@/components/app/recurring-form";
import { BackHeader, Screen, ScreenSkeleton } from "@/components/app/screen";
import { EmptyState } from "@/components/ui/primitives";
import { api, type RecurringRule } from "@/lib/data";
import { useCouple, useLive } from "@/lib/data/hooks";
import { PremiumGate } from "./list";

export function NewRecurring() {
  const c = useCouple();
  if (!c.data) return <ScreenSkeleton />;
  return (
    <PremiumGate title="New repeating cost">
      <RecurringForm me={c.data.me} partner={c.data.partner} />
    </PremiumGate>
  );
}

// The rule is read once when the form opens, so a change from the partner
// doesn't reset what is being typed.
export function EditRecurring() {
  const { id } = useParams<{ id: string }>();
  const c = useCouple();
  const live = useLive(() => api.listRecurring(), [id]);
  const [first, setFirst] = useState<RecurringRule | null | undefined>(undefined);
  if (first === undefined && live.data) setFirst(live.data.find((r) => r.id === id) ?? null);
  if (live.error) {
    return (
      <Screen>
        <BackHeader title="Edit repeating cost" back="/plan/recurring" />
        <EmptyState icon={SearchX} title="Can't load this right now" body={live.error.message} />
      </Screen>
    );
  }
  if (!c.data || first === undefined) return <ScreenSkeleton />;
  if (!first) {
    return (
      <Screen>
        <BackHeader title="Edit repeating cost" back="/plan/recurring" />
        <EmptyState icon={SearchX} title="Not found" body="It was deleted, or it's private to your partner." />
      </Screen>
    );
  }
  return (
    <PremiumGate title="Edit repeating cost">
      <RecurringForm me={c.data.me} partner={c.data.partner} editing={first} />
    </PremiumGate>
  );
}
