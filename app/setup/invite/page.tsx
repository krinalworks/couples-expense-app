"use client";

import { useRouter } from "next/navigation";
import { BRAND } from "@/lib/brand";
import { useEffect, useState } from "react";
import { SetupStep } from "@/components/app/setup-step";
import { Banner, Button } from "@/components/ui/primitives";
import { ShareCard } from "@/components/ui/setup";
import { api, type Invite } from "@/lib/data";
import { useAction, useCouple } from "@/lib/data/hooks";
import { inviteLink } from "@/lib/invite";

// S06 Invite your partner.
export default function InvitePage() {
  const router = useRouter();
  const couple = useCouple();
  const [inv, setInv] = useState<Invite | null>(null);
  const make = useAction(async () => setInv(await api.createInvite()));
  const partner = couple.data?.partner;

  useEffect(() => {
    if (!couple.data || inv || make.pending) return;
    if (couple.data.partner.userId) { router.replace("/home"); return; }
    api.currentInvite().then((i) => (i ? setInv(i) : make.run()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [couple.data]);

  const me = couple.data?.me.name ?? "";
  return (
    <SetupStep step={4} title={partner ? `Invite ${partner.name}` : "Invite your partner"} allowCouple
      intro="Once they join, everything either of you adds shows up for both, right away."
      footer={<Button variant="ghost" size="lg" block onClick={() => router.replace("/home")}>Start without them</Button>}>
      <div className="grid gap-4">
        {make.error && <Banner tone="danger">{make.error}</Banner>}
        {inv && partner ? (
          <ShareCard
            code={inv.code}
            link={inviteLink(inv)}
            partnerName={partner.name}
            expired={new Date(inv.expiresAt) < new Date()}
            onRenew={() => make.run()}
            renewing={make.pending}
            message={`${me} invited you to ${BRAND.name}, so you can track what you spend together. Join here: ${inviteLink(inv)} (or enter code ${inv.code})`}
          />
        ) : (
          <div className="h-56 animate-pulse rounded-lg bg-surface-2" aria-label="Making your invite" />
        )}
        <p className="text-sm text-muted">The link works for 7 days. Making a new one cancels the old one. You can find it again on Home.</p>
      </div>
    </SetupStep>
  );
}
