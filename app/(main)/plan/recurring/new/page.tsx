import { Suspense } from "react";
import { ScreenSkeleton } from "@/components/app/screen";
import { NewRecurring } from "../edit";

export const metadata = { title: "New repeating cost" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <NewRecurring />
    </Suspense>
  );
}
