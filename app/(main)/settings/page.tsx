"use client";

import { Bell, Crown, Database, HeartHandshake, LogOut, Palette, Shield, Tags, Trash2, UserRound, Users, RefreshCw, Shuffle } from "lucide-react";
import { useRouter } from "next/navigation";
import { BackHeader, Screen } from "@/components/app/screen";
import { useToast } from "@/components/ui/overlay";
import { Avatar } from "@/components/ui/people";
import { ListGroup, ListRow } from "@/components/ui/primitives";
import { api } from "@/lib/data";
import { useCouple, useLive } from "@/lib/data/hooks";
import { person } from "@/lib/view";

// S27 Settings.
export default function SettingsPage() {
  const router = useRouter();
  const toast = useToast();
  const c = useCouple();
  const plan = useLive(() => api.features());
  if (!c.data) return null;
  const { me, partner, couple } = c.data;
  const rule = couple.splitRule;
  const [m1] = couple.members;
  const mineBps = me.id === m1.id ? rule.slot1Bps : 10000 - rule.slot1Bps;
  const split = rule.mode === "tracking_only" ? "Tracking only" : rule.mode === "equal" ? "Half each" : `You ${mineBps / 100}% · ${partner.name} ${(10000 - mineBps) / 100}%`;
  return (
    <Screen>
      <BackHeader title="Settings" back="/home" />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 px-4">
        <div className="flex items-center gap-3 py-2">
          <Avatar person={person(me)} size={56} />
          <div>
            <p className="text-lg">{me.name}</p>
            <p className="text-sm text-muted">{api.getSession()?.email}</p>
          </div>
        </div>
        <ListGroup label="You">
          <ListRow icon={UserRound} label="Profile" value={me.name} href="/settings/profile" />
          <ListRow icon={Bell} label="Notifications" href="/settings/notifications" />
          <ListRow icon={Shield} label="Security" href="/settings/security" />
        </ListGroup>
        <ListGroup label="Together">
          <ListRow icon={Users} label={partner.userId ? `Partner: ${partner.name}` : `Invite ${partner.name}`} value={partner.userId ? "Joined" : "Not joined"} href={partner.userId ? "/settings/couple" : "/setup/invite"} />
          <ListRow icon={HeartHandshake} label="How you split" value={split} href="/settings/couple" />
          <ListRow icon={Tags} label="Categories" href="/settings/categories" />
          <ListRow icon={Crown} label="Plan" value={plan.data ? (plan.data.plan === "premium" ? "Premium" : "Free") : ""} href="/settings/plans" />
        </ListGroup>
        <ListGroup label="Data">
          <ListRow icon={Database} label="Download or import" href="/settings/data" />
          <ListRow icon={Palette} label="Design system" href="/design" />
        </ListGroup>
        {api.isDemo && <ListGroup label="Demo">
          <ListRow icon={Shuffle} label={`Use the app as ${partner.name}`} onClick={async () => {
            try { await api.switchToPartner(); router.replace("/home"); } catch (e) { toast({ text: (e as Error).message, tone: "error" }); }
          }} />
          <ListRow icon={RefreshCw} label="Erase demo data" destructive onClick={() => { api.reset(); router.replace("/welcome"); }} />
        </ListGroup>}
        <ListGroup>
          <ListRow icon={LogOut} label="Sign out" onClick={async () => { await api.signOut(); router.replace("/welcome"); }} />
          {!api.isDemo && <ListRow icon={LogOut} label="Sign out on all devices" onClick={async () => { await api.signOut(true); router.replace("/welcome"); }} />}
          <ListRow icon={Trash2} label={`Unlink from ${partner.name}`} destructive href="/settings/unlink" />
        </ListGroup>
      </div>
    </Screen>
  );
}
