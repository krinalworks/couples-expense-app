import { Suspense } from "react";
import { ScreenSkeleton } from "@/components/app/screen";
import { EditExpense } from "./edit";

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <EditExpense />
    </Suspense>
  );
}
