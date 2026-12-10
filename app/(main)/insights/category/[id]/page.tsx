import { Suspense } from "react";
import { ScreenSkeleton } from "@/components/app/screen";
import { CategoryDetail } from "./detail";

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <CategoryDetail />
    </Suspense>
  );
}
