import { WifiOff } from "lucide-react";
import Link from "next/link";

// Shown by the service worker when a screen that was never opened online is opened offline.
export const metadata = { title: "Offline" };

export default function OfflinePage() {
  return (
    <main className="grid min-h-dvh place-items-center px-6 text-center">
      <div className="flex max-w-80 flex-col items-center">
        <div className="mb-4 grid size-16 place-items-center rounded-pill bg-accent-soft text-on-accent-soft">
          <WifiOff aria-hidden className="size-7" />
        </div>
        <h1 className="text-xl">You&apos;re offline</h1>
        <p className="mt-1 text-sm text-muted">This screen needs a connection the first time. You can still add expenses; they sync when you&apos;re back online.</p>
        <div className="mt-6 flex gap-3">
          <Link href="/add" className="inline-flex h-11 items-center rounded-pill bg-accent px-5 font-semibold text-on-accent">Add expense</Link>
          <Link href="/home" className="inline-flex h-11 items-center rounded-pill bg-surface-2 px-5 font-semibold">Home</Link>
        </div>
      </div>
    </main>
  );
}
