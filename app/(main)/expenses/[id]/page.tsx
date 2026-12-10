import { Suspense } from "react";
import { ScreenSkeleton } from "@/components/app/screen";
import { ExpenseDetail } from "./detail";

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <ExpenseDetail />
    </Suspense>
  );
}
