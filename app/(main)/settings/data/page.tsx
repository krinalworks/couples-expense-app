"use client";

import { Download, FileJson, FileUp, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BackHeader, Screen } from "@/components/app/screen";
import { ConfirmDialog, useToast } from "@/components/ui/overlay";
import { Banner, Button, Card, CardTitle } from "@/components/ui/primitives";
import { api } from "@/lib/data";
import { useAction, useCouple } from "@/lib/data/hooks";
import { today } from "@/lib/dates";

const csvCell = (v: string | number | null | undefined) => {
  const s = v == null ? "" : String(v);
  // Quote, and stop spreadsheet formulas (a cell starting with = + - @).
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

// S34 Your data: CSV download now; import and account deletion later.
export default function DataPage() {
  const toast = useToast();
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const del = useAction(async () => {
    const r = await fetch("/api/account/delete", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirm: "DELETE" }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Couldn't delete your account. Try again.");
    await api.signOut();
    router.replace("/welcome");
  });
  const c = useCouple();
  const exp = useAction(async () => {
    const { me, partner } = c.data!;
    const [list, cats] = await Promise.all([api.listExpenses({ limit: 100000 }), api.listCategories()]);
    const who = (id: string) => (id === me.id ? me.name : partner.name);
    const rows = [
      ["Date", "Name", "Category", "Amount (INR)", "Paid by", "Type", `${me.name}'s share`, `${partner.name}'s share`, "Note"],
      ...list.map((e) => [
        e.spentOn, e.title ?? "", cats.find((k) => k.id === e.categoryId)?.name ?? "", (e.amountMinor / 100).toFixed(2), who(e.paidBy),
        e.scope === "personal" ? "Personal" : e.splitKind === "treat" ? "Treat" : e.splitKind === "on_behalf" ? "For partner" : "Shared",
        ...[me.id, partner.id].map((id) => { const s = e.shares.find((x) => x.memberId === id); return s ? (s.owedMinor / 100).toFixed(2) : ""; }),
        e.note ?? "",
      ]),
    ];
    const blob = new Blob(["﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `expenses-${today()}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast({ text: `Downloaded ${list.length} expenses`, tone: "success" });
  });
  return (
    <Screen>
      <BackHeader title="Your data" back="/settings" />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 px-4">
        <Card className="grid gap-3">
          <CardTitle>Download everything</CardTitle>
          <p className="text-sm text-muted">A CSV file of every expense you can see, with each of your shares. Opens in Excel, Google Sheets or Numbers. Always free.</p>
          <Button icon={Download} loading={exp.pending} onClick={() => exp.run()}>Download CSV</Button>
          {exp.error && <Banner tone="danger">{exp.error}</Banner>}
        </Card>
        {!api.isDemo && (
          <Card className="grid gap-3">
            <CardTitle>Full copy</CardTitle>
            <p className="text-sm text-muted">Everything in one file: expenses, shares, payments between you, categories and budgets. For your records or another app.</p>
            <Button variant="secondary" icon={FileJson} onClick={() => { const a = document.createElement("a"); a.href = "/api/export?format=json"; a.download = ""; a.click(); }}>Download full copy (JSON)</Button>
          </Card>
        )}
        <Card className="grid gap-2">
          <CardTitle>Coming next</CardTitle>
          <p className="flex items-center gap-2 text-sm text-muted"><FileUp aria-hidden className="size-4" /> Bring in your history from another app (CSV)</p>
        </Card>
        {!api.isDemo && (
          <Card className="grid gap-3">
            <CardTitle>Delete your account</CardTitle>
            <p className="text-sm text-muted">Deletes your login and stops any subscription you pay for. Your shared space closes for both of you, and your partner has 30 days to download their copy before it&apos;s erased.</p>
            <Button variant="danger" icon={Trash2} loading={del.pending} onClick={() => setConfirm(true)}>Delete my account</Button>
            {del.error && <Banner tone="danger">{del.error}</Banner>}
          </Card>
        )}
      </div>
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="Delete your account?" destructive confirmLabel="Delete" typeToConfirm="delete"
        body="This can't be undone. Download your data first if you want a copy."
        onConfirm={() => { setConfirm(false); del.run(); }} />
    </Screen>
  );
}
