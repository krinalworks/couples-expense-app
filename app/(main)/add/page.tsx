"use client";

import { ExpenseForm } from "@/components/app/expense-form";
import { ScreenSkeleton } from "@/components/app/screen";
import { useCouple } from "@/lib/data/hooks";

// S09 Add expense.
export default function AddPage() {
  const c = useCouple();
  if (!c.data) return <ScreenSkeleton />;
  return (
    <main className="mx-auto w-full max-w-[480px]">
      <ExpenseForm couple={c.data.couple} me={c.data.me} partner={c.data.partner} />
    </main>
  );
}
