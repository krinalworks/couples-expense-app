"use client";

import { Bell, Download, Inbox, LogOut, Moon, Pencil, Plane, Plus, ReceiptText, Search, Sun, Trash2, User } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { sampleCategories as cats } from "@/lib/categories";
import type { Person } from "@/lib/partners";
import { CategoryRanking, DailyLine, MonthlyBars } from "@/components/ui/charts";
import {
  ActivityRow, CategoryChips, CategoryIcon, DateChips, DayHeader, ExpenseRow, FilterChip, ForSelector, SearchBar, SettlementRow,
  type ForChoice,
} from "@/components/ui/expense";
import { AmountKeypad, BalanceCard, BudgetMeter, ContributionBar, GoalCard, Money } from "@/components/ui/money";
import { MonthPicker, ScreenHeader, TabBar } from "@/components/ui/nav";
import { ConfirmDialog, Sheet, ToastProvider, useToast } from "@/components/ui/overlay";
import { Avatar, AvatarPair, PayerToggle, SwatchPicker } from "@/components/ui/people";
import {
  Banner, Button, Card, CardTitle, EmptyState, IconButton, ListGroup, ListRow, RadioCards, Segmented, Skeleton, Switch, SyncBadge, TextField,
} from "@/components/ui/primitives";
import { OtpInput, PaywallCard, ShareCard } from "@/components/ui/setup";
import { parseAmount } from "@/lib/money";

const priya: Person = { name: "Priya", colour: "teal", joined: true };
const aarav: Person = { name: "Aarav", colour: "coral", joined: true };
const pending: Person = { name: "Aarav", colour: "coral", joined: false };
const cat = (id: string) => cats.find((c) => c.id === id)!;

const usual = Array.from({ length: 31 }, (_, i) => Math.round(4_200_000 * ((i + 1) / 31) ** 0.95));
const cumulative = [180000, 420000, 470000, 1310000, 1390000, 1560000, 1610000, 1890000, 2050000, 2110000];

export function Showcase() {
  return (
    <ToastProvider>
      <Page />
    </ToastProvider>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-8">
      <h2 id={id} className="mb-3 px-4 text-xs font-semibold uppercase tracking-wider text-muted">{title}</h2>
      <div className="grid gap-3 px-4">{children}</div>
    </section>
  );
}

function Page() {
  const toast = useToast();
  const [theme, setTheme] = useState<"light" | "dark">("light");
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);

  const [amount, setAmount] = useState("640");
  const [payer, setPayer] = useState<"me" | "partner">("me");
  const [forWho, setForWho] = useState<ForChoice>("us");
  const [category, setCategory] = useState("groceries");
  const [period, setPeriod] = useState<"month" | "year">("month");
  const [date, setDate] = useState<"today" | "yesterday" | "custom">("today");
  const [colour, setColour] = useState<Person["colour"]>("teal");
  const [plan, setPlan] = useState<"split" | "track">("split");
  const [priv, setPriv] = useState(false);
  const [notify, setNotify] = useState(true);
  const [q, setQ] = useState("");
  const [otp, setOtp] = useState("4821");
  const [sheet, setSheet] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [unlink, setUnlink] = useState(false);
  const minor = parseAmount(amount) ?? 0;

  return (
    <main className="mx-auto min-h-dvh max-w-[480px] bg-bg pb-32">
      <ScreenHeader
        subtitle="Primitives in isolation"
        title="Design system"
        actions={
          <IconButton
            label={theme === "light" ? "Dark mode" : "Light mode"}
            icon={theme === "light" ? Moon : Sun}
            onClick={() => setTheme(theme === "light" ? "dark" : "light")}
          />
        }
      />
      <p className="px-4 text-sm text-muted">The accent is Humdo&apos;s jamun plum. Partners default to amber and violet.</p>

      <Section id="type" title="Type & money">
        <Card>
          <p className="text-display tabular">₹42,180</p>
          <p className="text-2xl">Heading 28</p>
          <p className="text-xl">Heading 20</p>
          <p className="text-lg">Title 18</p>
          <p className="text-base">Body 16 — Priya paid for groceries at the weekly market.</p>
          <p className="text-sm text-muted">Small 14, muted — 2 hours ago</p>
          <p className="text-xs text-muted">Caption 12</p>
          <div className="mt-3 flex flex-wrap gap-4">
            <Money minor={64000} />
            <Money minor={1234550} paise="always" />
            <Money minor={250000} tone="in" signed />
            <Money minor={-89000} tone="out" signed />
            <Money minor={64000} hidden />
          </div>
        </Card>
      </Section>

      <Section id="buttons" title="Buttons">
        <Card className="grid gap-2">
          <div className="flex flex-wrap gap-2">
            <Button>Save</Button>
            <Button variant="secondary">Cancel</Button>
            <Button variant="ghost">Edit</Button>
            <Button variant="danger" icon={Trash2}>Delete</Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" icon={Plus}>Small</Button>
            <Button loading>Saving</Button>
            <Button disabled>Disabled</Button>
            <IconButton label="Search" icon={Search} />
            <IconButton label="Notifications" icon={Bell} tinted />
          </div>
          <Button block size="lg" onClick={() => toast({ text: "Saved ₹640 for groceries", tone: "success", undo: () => {} })}>
            Show a toast
          </Button>
          <Button block variant="secondary" onClick={() => toast({ text: "Couldn't save. Check your connection.", tone: "error" })}>
            Show an error toast
          </Button>
        </Card>
      </Section>

      <Section id="people" title="People">
        <Card className="grid gap-4">
          <div className="flex items-center gap-3">
            <Avatar person={priya} size={56} />
            <Avatar person={aarav} />
            <Avatar person={pending} />
            <AvatarPair a={priya} b={aarav} />
          </div>
          <PayerToggle me={priya} partner={aarav} value={payer} onChange={setPayer} />
          <div>
            <p className="mb-2 text-sm font-semibold">Your colour</p>
            <SwatchPicker value={colour} onChange={setColour} partner={aarav} />
          </div>
        </Card>
      </Section>

      <Section id="add" title="Add an expense">
        <Card className="grid gap-4">
          <AmountKeypad value={amount} onChange={setAmount} />
          <CategoryChips categories={cats} value={category} onChange={setCategory} />
          <ForSelector value={forWho} onChange={setForWho} partner={aarav} amountMinor={minor} partnerShareMinor={Math.round(minor / 2)} />
          <DateChips value={date} onChange={setDate} />
          <Button block size="lg" onClick={() => setSheet(true)}>Open as a sheet</Button>
        </Card>
      </Section>

      <Section id="fields" title="Fields & choices">
        <Card className="grid gap-4">
          <TextField label="Your name" defaultValue="Priya" />
          <TextField label="Monthly budget" prefix="₹" inputMode="decimal" defaultValue="40,000" hint="For everything you spend together." />
          <TextField label="Email" defaultValue="priya@" error="Enter a full email address, like name@example.com." />
          <Segmented label="Period" value={period} onChange={setPeriod} options={[{ value: "month", label: "Month" }, { value: "year", label: "Year" }]} />
          <RadioCards
            label="How you handle money"
            value={plan}
            onChange={setPlan}
            options={[
              { value: "split", title: "We split costs", description: "Keep a running balance and settle up." },
              { value: "track", title: "We pool our money", description: "Just track spending. No balance." },
            ]}
          />
          <Switch label="Private space" description="Personal expenses only you can see." checked={priv} onCheckedChange={setPriv} />
          <Switch label="Notify me when Aarav adds" checked={notify} onCheckedChange={setNotify} />
          <Switch label="Daily reminder" description="Premium" checked={false} onCheckedChange={() => {}} disabled />
          <OtpInput value={otp} onChange={setOtp} email="priya@example.com" />
          <OtpInput value="123456" onChange={() => {}} email="priya@example.com" error="That code didn't match. Try again or send a new one." />
        </Card>
      </Section>

      <Section id="home" title="Balance, contributions, budgets">
        <BalanceCard me={priya} partner={aarav} netMinor={345000} onSettle={() => setConfirm(true)} />
        <BalanceCard me={priya} partner={aarav} netMinor={-120050} />
        <BalanceCard me={priya} partner={aarav} netMinor={0} />
        <BalanceCard me={priya} partner={aarav} netMinor={0} loading />
        <Card>
          <CardTitle>Who paid this month</CardTitle>
          <ContributionBar a={priya} b={aarav} aMinor={2480000} bMinor={1738000} />
        </Card>
        <Card className="grid gap-4">
          <BudgetMeter label="This month" spentMinor={2840000} limitMinor={4000000} large />
          <BudgetMeter label="Eating out" spentMinor={720000} limitMinor={800000} />
          <BudgetMeter label="Shopping" spentMinor={960000} limitMinor={800000} />
        </Card>
        <GoalCard name="Goa trip" targetMinor={6000000} byA={2100000} byB={1500000} a={priya} b={aarav} due="March" icon={<Plane aria-hidden className="size-5" />} />
        <GoalCard name="Emergency fund" targetMinor={10000000} byA={6000000} byB={4200000} a={priya} b={aarav} reached />
      </Section>

      <Section id="lists" title="Expense list">
        <SearchBar value={q} onChange={setQ} filterCount={2} />
        <div className="flex flex-wrap gap-2">
          <FilterChip label="Paid by Priya" onRemove={() => {}} />
          <FilterChip label="Groceries" onRemove={() => {}} />
          <FilterChip label="Has receipt" onToggle={() => {}} />
          <FilterChip label="Private" active onToggle={() => {}} />
        </div>
        <Card className="overflow-hidden p-0">
          <DayHeader label="Today" totalMinor={154000} />
          <ExpenseRow e={{ id: "1", title: "Weekly vegetables", category: cat("groceries"), amountMinor: 64000, paidBy: priya, meta: "split equally" }} />
          <ExpenseRow e={{ id: "2", title: "Dinner at Bombay Canteen", category: cat("eating_out"), amountMinor: 90000, paidBy: aarav, meta: "Aarav's treat", photo: true, sync: "waiting" }} />
          <DayHeader label="Yesterday" totalMinor={4500000} />
          <ExpenseRow e={{ id: "3", title: "Rent", category: cat("rent"), amountMinor: 4500000, paidBy: priya, recurring: true }} />
          <ExpenseRow e={{ id: "4", title: "Birthday gift", category: cat("gifts"), amountMinor: 350000, paidBy: priya, personal: true, isPrivate: true }} />
          <ExpenseRow e={{ id: "5", title: "Cab to airport", category: cat("cabs"), amountMinor: 78000, paidBy: aarav, deleted: true }} onRestore={() => {}} />
          <SettlementRow from={aarav} to={priya} amountMinor={500000} meta="UPI · 3 Dec" />
        </Card>
        <Card className="grid gap-3">
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </Card>
        <Card>
          <EmptyState icon={ReceiptText} title="No expenses yet" body="Tap + and add the last thing you paid for. Aarav will see it right away." action={<Button icon={Plus}>Add expense</Button>} />
        </Card>
        <Card>
          <EmptyState icon={Search} title="Nothing matches “sushi”" body="Try fewer words, or clear the filters." action={<Button variant="secondary">Clear filters</Button>} />
        </Card>
      </Section>

      <Section id="cats" title="Category icons">
        <Card className="flex flex-wrap gap-3">
          {cats.map((c) => <CategoryIcon key={c.id} category={c} label />)}
        </Card>
      </Section>

      <Section id="charts" title="Charts">
        <Card>
          <div className="mb-2 flex items-center justify-between">
            <MonthPicker label="December" onPrev={() => {}} onNext={() => {}} nextDisabled />
          </div>
          <CardTitle>Spent so far vs usual</CardTitle>
          <DailyLine cumulative={cumulative} usual={usual} daysInMonth={31} monthLabel="December" />
        </Card>
        <Card>
          <CardTitle>Last 6 months</CardTitle>
          <MonthlyBars
            initial={5}
            months={[
              { label: "Jul", long: "July", minor: 3820000 },
              { label: "Aug", long: "August", minor: 4110000 },
              { label: "Sep", long: "September", minor: 3640000 },
              { label: "Oct", long: "October", minor: 5230000 },
              { label: "Nov", long: "November", minor: 4380000 },
              { label: "Dec", long: "December so far", minor: 2110000 },
            ]}
          />
        </Card>
        <Card>
          <CardTitle>Where it went</CardTitle>
          <CategoryRanking
            totalMinor={4218000}
            rows={[
              { category: cat("rent"), minor: 2500000 },
              { category: cat("groceries"), minor: 610000 },
              { category: cat("eating_out"), minor: 420000 },
              { category: cat("food_delivery"), minor: 230000 },
              { category: cat("cabs"), minor: 180000 },
              { category: cat("utilities"), minor: 150000 },
              { category: cat("health"), minor: 80000 },
              { category: cat("gifts"), minor: 48000 },
            ]}
          />
        </Card>
        <Card>
          <CardTitle>A new couple</CardTitle>
          <DailyLine cumulative={[]} usual={[]} daysInMonth={31} monthLabel="December" empty />
        </Card>
      </Section>

      <Section id="feedback" title="Banners, sync, activity">
        <Banner action={<Button size="sm" variant="secondary">Install</Button>}>Add this app to your Home Screen to get notifications.</Banner>
        <Banner tone="warning" onDismiss={() => {}}>You&apos;re offline. New expenses will sync when you&apos;re back.</Banner>
        <Banner tone="danger">Your payment didn&apos;t go through. Premium ends in 3 days.</Banner>
        <div className="flex flex-wrap gap-3">
          <SyncBadge state="synced" />
          <SyncBadge state="waiting" />
          <SyncBadge state="failed" onRetry={() => {}} />
        </div>
        <Card className="overflow-hidden p-0">
          <ActivityRow who={aarav} text={<><b>Aarav</b> added Dinner, ₹900</>} when="5 min ago" unread />
          <ActivityRow who={priya} text={<><b>You</b> edited Rent</>} detail="₹44,000 → ₹45,000" when="Yesterday" />
          <ActivityRow who={aarav} text={<><b>Aarav</b> settled up ₹5,000</>} when="3 Dec" action={<Button size="sm" variant="secondary">View</Button>} />
        </Card>
      </Section>

      <Section id="setup" title="Invite & premium">
        <ShareCard code="KX7Q2M" link="https://example.app/j/KX7Q2M" partnerName="Aarav" />
        <ShareCard code="KX7Q2M" link="" partnerName="Aarav" expired />
        <PaywallCard />
      </Section>

      <Section id="settings" title="Settings list">
        <ListGroup label="Account">
          <ListRow icon={User} label="Profile" value="Priya" href="#" />
          <ListRow icon={Download} label="Download all your data" href="#" />
          <ListRow icon={Pencil} label="Currency" value="INR ₹" disabled />
        </ListGroup>
        <ListGroup>
          <ListRow icon={LogOut} label="Sign out" onClick={() => {}} />
          <ListRow icon={Trash2} label="Unlink from Aarav" destructive onClick={() => setUnlink(true)} />
        </ListGroup>
        <Card>
          <EmptyState icon={Inbox} title="All caught up" body="When Aarav adds or changes something, it shows here." />
        </Card>
      </Section>

      <Section id="nav" title="Navigation">
        <TabBar active="home" badges={{ expenses: 3 }} fixed={false} label="Tab bar preview" />
      </Section>

      <TabBar active="home" onAdd={() => setSheet(true)} />

      <Sheet
        open={sheet}
        onOpenChange={setSheet}
        title="Add expense"
        footer={<Button block size="lg" onClick={() => { setSheet(false); toast({ text: `Saved ${amount ? "₹" + amount : ""} for ${cat(category).name.toLowerCase()}`, tone: "success", undo: () => {} }); }}>Save</Button>}
      >
        <div className="grid gap-4">
          <AmountKeypad value={amount} onChange={setAmount} />
          <PayerToggle me={priya} partner={aarav} value={payer} onChange={setPayer} />
          <CategoryChips categories={cats} value={category} onChange={setCategory} />
        </div>
      </Sheet>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Record ₹3,450 from Aarav?"
        body="This sets your balance to zero. Both of you will see it in activity."
        confirmLabel="Record payment"
        onConfirm={() => toast({ text: "Settled up", tone: "success", undo: () => {} })}
      />
      <ConfirmDialog
        open={unlink}
        onOpenChange={setUnlink}
        title="Unlink from Aarav?"
        body="You'll each keep a copy of your shared history. Your shared space is deleted after 30 days."
        confirmLabel="Unlink"
        destructive
        typeToConfirm="unlink"
        onConfirm={() => {}}
      />
    </main>
  );
}
