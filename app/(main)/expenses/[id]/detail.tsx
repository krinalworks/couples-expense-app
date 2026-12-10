"use client";

import { CalendarDays, Lock, Pencil, RotateCcw, SearchX, StickyNote, Trash2, Users } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { BackHeader, Screen, ScreenSkeleton } from "@/components/app/screen";
import { CategoryIcon } from "@/components/ui/expense";
import { Money } from "@/components/ui/money";
import { useToast } from "@/components/ui/overlay";
import { Avatar } from "@/components/ui/people";
import { Banner, Button, Card, EmptyState } from "@/components/ui/primitives";
import { api, type Expense, type Member } from "@/lib/data";
import { useAction, useCouple, useLive } from "@/lib/data/hooks";
import { ago, dayLabel } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { useGoBack } from "@/lib/nav";
import { person } from "@/lib/view";

function forText(e: Expense, me: Member, partner: Member) {
  const payer = e.paidBy === me.id ? "you" : partner.name;
  if (e.scope === "personal") return e.paidBy === me.id ? "Just yours" : `Just ${partner.name}'s`;
  if (e.splitKind === "treat") return `${payer === "you" ? "Your" : `${partner.name}'s`} treat. Nobody owes.`;
  if (e.splitKind === "on_behalf") return e.paidBy === me.id ? `For ${partner.name}. They owe it all.` : "For you. You owe it all.";
  if (!e.shares.length) return "Counted in your shared spending";
  return e.splitKind === "rule" ? "Shared, your usual split" : e.splitKind === "equal" ? "Shared, half each" : "Shared, split differently for this one";
}

// S12 Expense detail.
export function ExpenseDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const back = useGoBack("/expenses");
  const toast = useToast();
  const c = useCouple();
  const e = useLive(() => api.getExpense(id), [id]);
  const cats = useLive(() => api.listCategories());
  const del = useAction(async () => {
    await api.deleteExpense(id);
    toast({ text: "Expense deleted", tone: "success", undo: () => { api.restoreExpense(id); } });
    back();
  });
  const restore = useAction(() => api.restoreExpense(id));

  if (!c.data || e.loading || cats.loading) return <ScreenSkeleton />;
  const { me, partner } = c.data;
  if (!e.data) {
    return (
      <Screen>
        <BackHeader title="Expense" back="/expenses" />
        <div className="px-4 pt-10"><EmptyState icon={SearchX} title="Can't find this expense" body="It may have been removed for good, or it's private to your partner." /></div>
      </Screen>
    );
  }
  const x = e.data;
  const cat = cats.data?.find((k) => k.id === x.categoryId);
  const payer = x.paidBy === me.id ? me : partner;
  const nameOf = (mid: string | null) => (mid === me.id ? "you" : mid === partner.id ? partner.name : "someone");

  return (
    <Screen>
      <BackHeader title="" back="/expenses" action={!x.deletedAt ? <Button variant="ghost" size="sm" icon={Pencil} onClick={() => router.push(`/expenses/${x.id}/edit`)}>Edit</Button> : undefined} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 px-4">
        {x.deletedAt && (
          <Banner tone="warning" action={<Button size="sm" variant="secondary" icon={RotateCcw} loading={restore.pending} onClick={() => restore.run()}>Restore</Button>}>
            Deleted {ago(x.deletedAt)} by {nameOf(x.updatedBy)}. It&apos;s gone for good after 30 days.
          </Banner>
        )}
        <div className="flex flex-col items-center pt-2 text-center">
          {cat && <CategoryIcon category={cat} size="lg" />}
          <h1 className="mt-3 text-xl">{x.title || cat?.name}</h1>
          <Money minor={x.amountMinor} size="display" className={x.deletedAt ? "text-muted line-through" : undefined} />
          {x.isPrivate && <p className="mt-1 inline-flex items-center gap-1 text-sm text-muted"><Lock aria-hidden className="size-4" /> Private. Only you can see it.</p>}
        </div>

        <Card className="grid gap-0 divide-y divide-border p-0">
          <Row icon={<Avatar person={person(payer)} size={24} decorative />} label="Paid by">{payer.id === me.id ? "You" : payer.name}</Row>
          <Row icon={<Users aria-hidden className="size-5 text-muted" />} label="For">{forText(x, me, partner)}</Row>
          {x.shares.length > 0 && x.splitKind !== "treat" && (
            <div className="px-4 py-3">
              {x.shares.map((s) => (
                <p key={s.memberId} className="flex justify-between py-0.5 text-sm">
                  <span className="text-muted">{s.memberId === me.id ? "Your" : `${partner.name}'s`} share</span>
                  <span className="font-semibold tabular">{formatMoney(s.owedMinor)}</span>
                </p>
              ))}
            </div>
          )}
          <Row icon={cat ? <CategoryIcon category={cat} size="sm" /> : null} label="Category">{cat?.name ?? "Other"}</Row>
          <Row icon={<CalendarDays aria-hidden className="size-5 text-muted" />} label="Date">{dayLabel(x.spentOn)}</Row>
          {x.note && <Row icon={<StickyNote aria-hidden className="size-5 text-muted" />} label="Note">{x.note}</Row>}
        </Card>

        <p className="text-center text-sm text-muted">
          Added by {nameOf(x.createdBy)} {ago(x.createdAt)}
          {x.version > 1 && !x.deletedAt && x.updatedAt !== x.createdAt ? ` · edited by ${nameOf(x.updatedBy)} ${ago(x.updatedAt)}` : ""}
        </p>

        {!x.deletedAt && (
          <Button variant="secondary" block icon={Trash2} loading={del.pending} onClick={() => del.run()} className="text-danger-text">Delete expense</Button>
        )}
        {(del.error || restore.error) && <Banner tone="danger">{del.error ?? restore.error}</Banner>}
      </div>
    </Screen>
  );
}

function Row({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-14 items-center gap-3 px-4 py-2">
      <span className="grid size-6 place-items-center">{icon}</span>
      <span className="text-sm text-muted">{label}</span>
      <span className="ml-auto text-right text-base">{children}</span>
    </div>
  );
}
