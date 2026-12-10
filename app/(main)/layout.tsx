import { Suspense } from "react";
import { MainFrame, MainTabs, ScreenTracker } from "@/components/app/frame";

export default function MainLayout({ children }: LayoutProps<"/">) {
  return (
    <MainFrame>
      {children}
      <Suspense fallback={null}>
        <MainTabs />
        <ScreenTracker />
      </Suspense>
    </MainFrame>
  );
}
