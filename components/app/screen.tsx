"use client";

import { ChevronLeft, Hammer } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { EmptyState, Skeleton } from "@/components/ui/primitives";

/** The page column: phone width, centred on wide screens. */
export function Screen({ children, className, tabs }: { children: ReactNode; className?: string; tabs?: boolean }) {
  return (
    <main className={cn("mx-auto min-h-dvh w-full max-w-[480px] md:max-w-[560px]", tabs ? "pb-32" : "pb-10", className)}>
      {children}
    </main>
  );
}

/** Header with a back button, for screens below a tab. */
export function BackHeader({ title, back, action }: { title: string; back?: string; action?: ReactNode }) {
  const router = useRouter();
  const btn = "grid size-11 place-items-center rounded-pill hover:bg-surface-2 -ml-2";
  return (
    <header className="sticky top-0 z-20 flex items-center gap-1 bg-bg/90 px-4 pb-2 pt-[max(12px,env(safe-area-inset-top))] backdrop-blur-xl">
      {back ? (
        <Link href={back} aria-label="Back" className={btn}><ChevronLeft aria-hidden className="size-6" /></Link>
      ) : (
        <button onClick={() => router.back()} aria-label="Back" className={btn}><ChevronLeft aria-hidden className="size-6" /></button>
      )}
      <h1 className="flex-1 truncate text-lg">{title}</h1>
      {action}
    </header>
  );
}

/** A screen that exists in the map but is built in a later milestone. */
export function Planned({ id, title, milestone, what, back = "/home" }: { id: string; title: string; milestone: string; what: string; back?: string }) {
  return (
    <Screen>
      <BackHeader title={title} back={back} />
      <div className="px-4 pt-10">
        <EmptyState icon={Hammer} title="Coming soon" body={`${what} (${id}, planned for ${milestone}.)`} />
      </div>
    </Screen>
  );
}

export function ScreenSkeleton() {
  return (
    <div className="mx-auto grid max-w-[480px] gap-3 px-4 pt-6" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-8 w-1/2" />
      <Skeleton className="h-32" />
      <Skeleton className="h-16" />
      <Skeleton className="h-16" />
    </div>
  );
}
