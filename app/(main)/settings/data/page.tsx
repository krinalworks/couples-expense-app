"use client";

import { Download, FileUp, Trash2 } from "lucide-react";
import { BackHeader, Screen } from "@/components/app/screen";
import { useToast } from "@/components/ui/overlay";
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
        <Card className="grid gap-2">
          <CardTitle>Coming next</CardTitle>
          <p className="flex items-center gap-2 text-sm text-muted"><FileUp aria-hidden className="size-4" /> Import from a Splitwise CSV export</p>
          <p className="flex items-center gap-2 text-sm text-muted"><Trash2 aria-hidden className="size-4" /> Delete your account</p>
        </Card>
      </div>
    </Screen>
  );
}
