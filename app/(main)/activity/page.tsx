"use client";

import { Inbox } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { BackHeader, Screen } from "@/components/app/screen";
import { ActivityRow } from "@/components/ui/expense";
import { Card, EmptyState, Skeleton } from "@/components/ui/primitives";
import { api } from "@/lib/data";
import { useCouple, useLive } from "@/lib/data/hooks";
import { ago } from "@/lib/dates";
import { person } from "@/lib/view";

// S26 Activity: what changed and who changed it.
export default function ActivityPage() {
  const c = useCouple();
  const list = useLive(() => api.listActivity());
  const hasUnread = !!list.data?.some((a) => a.unread);
  useEffect(() => {
    if (!hasUnread) return;
    const t = setTimeout(() => api.markActivityRead(), 1500);
    return () => clearTimeout(t);
  }, [hasUnread]);
  if (!c.data) return null;
  const { me, partner } = c.data;
  return (
    <Screen>
      <BackHeader title="Activity" back="/home" />
      <div className="px-4">
        {!list.data ? (
          <Card className="grid gap-3"><Skeleton className="h-12" /><Skeleton className="h-12" /></Card>
        ) : list.data.length === 0 ? (
          <EmptyState icon={Inbox} title="All quiet" body={`When ${partner.name} adds or changes something, it shows here.`} />
        ) : (
          <Card className="overflow-hidden p-0" as="div">
            <ul className="divide-y divide-border">
              {list.data.map((a) => {
                const who = a.actorMember === me.id ? me : a.actorMember === partner.id ? partner : undefined;
                const text = a.actorMember === me.id ? a.summary.replace(new RegExp(`^${me.name}\\b`), "You") : a.summary;
                const row = <ActivityRow who={who ? person(who) : undefined} text={text} detail={a.detail} when={ago(a.createdAt)} unread={a.unread} />;
                return (
                  <li key={a.id}>
                    {a.entityId && a.type.startsWith("expense") ? <Link href={`/expenses/${a.entityId}`} className="block hover:bg-surface-2/60">{row}</Link> : row}
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
      </div>
    </Screen>
  );
}
