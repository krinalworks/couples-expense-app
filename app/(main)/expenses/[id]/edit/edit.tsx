"use client";

import { SearchX } from "lucide-react";
import { useParams } from "next/navigation";
import { ExpenseForm } from "@/components/app/expense-form";
import { BackHeader, Screen, ScreenSkeleton } from "@/components/app/screen";
import { EmptyState } from "@/components/ui/primitives";
import { api } from "@/lib/data";
import { useCouple, useLive } from "@/lib/data/hooks";
import { useState } from "react";

// S09 in edit mode. The version is fixed when the form opens, so a partner's
// change in the meantime is caught as a conflict on save.
export function EditExpense() {
  const { id } = useParams<{ id: string }>();
  const c = useCouple();
  const [first, setFirst] = useState<Awaited<ReturnType<typeof api.getExpense>> | undefined>(undefined);
  const live = useLive(() => api.getExpense(id), [id]);
  if (first === undefined && !live.loading) setFirst(live.data ?? null);
  if (!c.data || first === undefined) return <ScreenSkeleton />;
  if (!first || first.deletedAt) {
    return (
      <Screen>
        <BackHeader title="Edit expense" back="/expenses" />
        <EmptyState icon={SearchX} title="Can't edit this one" body="It was deleted, or it's private to your partner." />
      </Screen>
    );
  }
  return (
    <main className="mx-auto w-full max-w-[480px]">
      <ExpenseForm couple={c.data.couple} me={c.data.me} partner={c.data.partner} editing={first} />
    </main>
  );
}
