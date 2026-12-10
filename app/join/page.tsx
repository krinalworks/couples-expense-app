import { Suspense } from "react";
import { ScreenSkeleton } from "@/components/app/screen";
import { Join } from "./join";

export const metadata = { title: "Join your partner" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Join />
    </Suspense>
  );
}
