import { Suspense } from "react";
import { ScreenSkeleton } from "@/components/app/screen";
import { EditRecurring } from "../edit";

export const metadata = { title: "Edit repeating cost" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <EditRecurring />
    </Suspense>
  );
}
