import { Suspense } from "react";
import { ScreenSkeleton } from "@/components/app/screen";
import { RecurringList } from "./list";

export const metadata = { title: "Repeating costs" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <RecurringList />
    </Suspense>
  );
}
