"use client";

import { Download, FileJson, HeartCrack } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BackHeader, Screen, ScreenSkeleton } from "@/components/app/screen";
import { Money } from "@/components/ui/money";
import { ConfirmDialog, useToast } from "@/components/ui/overlay";
import { Banner, Button, Card, CardTitle } from "@/components/ui/primitives";
import { api } from "@/lib/data";
import { useAction, useCouple, useLive } from "@/lib/data/hooks";

const download = (format: "csv" | "json", closed = false) => {
  const a = document.createElement("a");
  a.href = `/api/export?format=${format}${closed ? "&closed=1" : ""}`;
  a.download = "";
  a.click();
};

const longDate = (ts: string) => new Date(ts).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

// S35 Unlink: ends the shared space for both partners, with a way to settle
// and take a copy first.
export function UnlinkScreen() {
  const router = useRouter();
  const toast = useToast();
  const c = useCouple();
  const bal = useLive(() => api.memberBalances());
  const [confirm, setConfirm] = useState(false);
  const unlink = useAction(async () => {
    await api.unlinkCouple();
    toast({ text: "Your shared space is closed", tone: "success" });
    router.replace("/setup/profile");
  });
  if (!c.data || !bal.data) return <Screen><BackHeader title="Unlink" back="/settings" /><ScreenSkeleton /></Screen>;
  const { me, partner } = c.data;
  const joined = !!partner.userId;
  const net = bal.data.find((b) => b.memberId === me.id)?.netMinor ?? 0;
  const word = c.data.couple.splitRule.mode === "tracking_only" ? 0 : net;

  return (
    <Screen>
      <BackHeader title="Unlink" back="/settings" />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 px-4">
        <div className="grid justify-items-center gap-2 pt-4 text-center">
          <span className="grid size-14 place-items-center rounded-pill bg-surface-2"><HeartCrack aria-hidden className="size-6 text-muted" /></span>
          <h2 className="text-xl font-semibold">Unlink from {partner.name}?</h2>
          <p className="max-w-sm text-sm text-muted">
            {joined
              ? "This closes your shared space for both of you. Neither of you can add to it or open it after this."
              : `${partner.name} hasn't joined yet, so this just closes the space you set up and cancels the invite.`}
          </p>
        </div>

        <Card className="grid gap-2">
          <CardTitle>What happens</CardTitle>
          <ul className="grid list-disc gap-1.5 pl-5 text-sm">
            <li>The app stops for both of you right away{joined ? `, and ${partner.name} sees a note the next time they open it` : ""}.</li>
            <li>Each of you can still download a copy for 30 days. After that it&apos;s erased for good.</li>
            <li>Your login stays. You can start a new shared space whenever you like.</li>
            <li>If you have Premium, it&apos;s cancelled and won&apos;t renew.</li>
          </ul>
        </Card>

        {word !== 0 && (
          <Banner tone="warning" action={<Link href="/balance/settle" className="font-semibold underline underline-offset-4">Settle up first</Link>}>
            {word > 0 ? <>{partner.name} still owes you <Money minor={word} /></> : <>You still owe {partner.name} <Money minor={-word} /></>}. Once you unlink, this can&apos;t be recorded in the app.
          </Banner>
        )}

        <Card className="grid gap-3">
          <CardTitle>Take a copy</CardTitle>
          <p className="text-sm text-muted">Every expense you can see, with each of your shares and the payments between you. Your partner&apos;s private expenses aren&apos;t included.</p>
          {api.isDemo
            ? <Button variant="secondary" icon={Download} onClick={() => router.push("/settings/data")}>Go to Your data</Button>
            : <div className="grid gap-2 sm:grid-cols-2">
                <Button variant="secondary" icon={Download} onClick={() => download("csv")}>Download CSV</Button>
                <Button variant="secondary" icon={FileJson} onClick={() => download("json")}>Full copy (JSON)</Button>
              </div>}
        </Card>

        {unlink.error && <Banner tone="danger">{unlink.error}</Banner>}
        <Button variant="danger" size="lg" block loading={unlink.pending} onClick={() => setConfirm(true)}>Unlink from {partner.name}</Button>
        <Button variant="ghost" block onClick={() => router.push("/settings")}>Keep things as they are</Button>
      </div>
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} destructive typeToConfirm="unlink"
        title={`Close your space with ${partner.name}?`}
        body="You can't undo this. You'll both have 30 days to download a copy."
        confirmLabel="Unlink" onConfirm={() => unlink.run()} />
    </Screen>
  );
}

/** Shown at the start of setup when the person's last shared space was closed. */
export function ClosedNotice() {
  const closed = useLive(() => api.closedCouple());
  const [hidden, setHidden] = useState(false);
  const d = closed.data;
  if (!d || hidden) return null;
  return (
    <Banner tone="info" onDismiss={() => setHidden(true)}
      action={api.isDemo ? undefined : (
        <span className="flex flex-wrap gap-x-4 gap-y-1">
          <button type="button" className="font-semibold underline underline-offset-4" onClick={() => download("csv", true)}>Download CSV</button>
          <button type="button" className="font-semibold underline underline-offset-4" onClick={() => download("json", true)}>Full copy (JSON)</button>
        </span>
      )}>
      {d.unlinkedByMe ? `You closed your shared space with ${d.partnerName}` : `${d.partnerName} closed your shared space`} on {longDate(d.unlinkedAt)}.
      {" "}You can download a copy until {longDate(d.eraseAfter)}.
    </Banner>
  );
}
