// Shapes returned by the data layer. They follow replica/schema.sql so the
// Supabase version (replica-backend) can replace the demo one without
// changing any screen.

import type { PartnerColour } from "@/lib/partners";

export type Id = string;
export type Minor = number; // paise
export type Slot = 1 | 2;

export interface Member {
  id: Id;
  coupleId: Id;
  userId: Id | null; // null until the partner joins
  slot: Slot;
  name: string;
  colour: PartnerColour;
  gender?: Gender;
  photo?: string;
  joinedAt: string | null;
}

export type Gender = "woman" | "man" | "non_binary" | "prefer_not";

export type SplitMode = "equal" | "income" | "custom" | "tracking_only";

export interface SplitRule {
  effectiveFrom: string; // yyyy-mm-dd
  mode: SplitMode;
  slot1Bps: number; // slot 1's share, 5000 = 50%
  slot1IncomeMinor?: Minor;
  slot2IncomeMinor?: Minor;
}

export type SettlePeriod = "monthly" | "semi_monthly" | "biweekly";

/** A shared space that was unlinked in the last 30 days (S35). */
export interface ClosedCouple {
  partnerName: string;
  unlinkedAt: string;
  eraseAfter: string;
  unlinkedByMe: boolean;
}

export interface Couple {
  id: Id;
  name: string | null;
  currency: "INR";
  createdAt: string;
  personalSpace: boolean;
  settlePeriod: SettlePeriod;
  periodAnchor: string | null; // a payday, for "every two weeks"
  members: [Member, Member];
  splitRule: SplitRule; // the one in force today
}

export interface Category {
  id: Id;
  key: string;
  name: string;
  icon: string;
  colour: string;
  kind: "fixed" | "variable" | "extra";
  position: number;
  archived: boolean;
}

export type SplitKind = "rule" | "equal" | "percent" | "exact" | "shares" | "treat" | "on_behalf" | "none";
export type Scope = "shared" | "personal";

export interface SplitParams {
  slot1Bps?: number;
  slot1Shares?: number;
  slot2Shares?: number;
  slot1OwedMinor?: Minor;
}

export interface Share {
  memberId: Id;
  paidMinor: Minor;
  owedMinor: Minor;
}

export interface Expense {
  id: Id;
  clientId: Id;
  coupleId: Id;
  amountMinor: Minor;
  currency: "INR";
  title: string | null;
  note: string | null;
  categoryId: Id;
  spentOn: string; // yyyy-mm-dd, in the couple's time zone
  paidBy: Id;
  scope: Scope;
  ownerMemberId: Id | null;
  isPrivate: boolean;
  splitKind: SplitKind;
  splitParams: SplitParams | null;
  shares: Share[]; // empty for personal expenses
  version: number;
  createdBy: Id | null;
  updatedBy: Id | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  /** Set when a repeating cost added this expense. */
  recurringRuleId?: Id | null;
  /** Only on expenses saved on this phone that haven't reached the server yet. */
  sync?: "waiting" | "failed";
  syncError?: string;
}

export interface ExpenseInput {
  id?: Id; // edit when set
  version?: number; // the version you edited, for conflict checks
  clientId: Id;
  amountMinor: Minor;
  title?: string | null;
  note?: string | null;
  categoryId: Id;
  spentOn?: string;
  paidBy: Id;
  scope?: Scope;
  isPrivate?: boolean;
  splitKind?: SplitKind;
  splitParams?: SplitParams | null;
}

export interface ListFilters {
  q?: string;
  from?: string;
  to?: string;
  categories?: Id[];
  paidBy?: Id;
  scope?: Scope | "all";
  includeDeleted?: boolean;
  limit?: number;
}

export interface Balance {
  memberId: Id;
  netMinor: Minor; // > 0: the partner owes this member
}

export type SettleMethod = "upi" | "cash" | "bank" | "other";

export interface Settlement {
  id: Id;
  clientId: Id;
  fromMember: Id;
  toMember: Id;
  amountMinor: Minor;
  method: SettleMethod;
  settledOn: string;
  note: string | null;
  createdBy: Id | null;
  createdAt: string;
  deletedAt: string | null;
}

export type ActivityType =
  | "expense_added" | "expense_edited" | "expense_deleted" | "expense_restored"
  | "settlement_added" | "settlement_deleted" | "partner_joined" | "split_changed" | "budget_set"
  | "bill_due" | "bill_reminder" | "settle_reminder";

export interface Activity {
  id: Id;
  type: ActivityType;
  actorMember: Id | null;
  entityId: Id | null;
  summary: string; // short text, written when the event happened
  detail?: string;
  createdAt: string;
}

export interface Invite {
  code: string; // 6 characters, shown to the inviter
  token: string; // goes in the link
  expiresAt: string;
}

export interface InvitePreview {
  inviterName: string;
  inviterColour: PartnerColour;
  placeholderName: string;
  placeholderColour: PartnerColour;
  expired: boolean;
  fromCode?: boolean; // joined with a short code: no preview, just the join form
}

export interface Budget {
  categoryId: Id | null; // null = overall
  amountMinor: Minor;
}

export type Frequency = "weekly" | "fortnightly" | "monthly" | "yearly";

export interface RecurringRule {
  id: Id;
  title: string | null;
  amountMinor: Minor;
  categoryId: Id;
  paidBy: Id;
  scope: Scope;
  isPrivate: boolean;
  frequency: Frequency;
  anchorOn: string; // first date, yyyy-mm-dd
  nextDueOn: string;
  endOn: string | null;
  remindDaysBefore: number | null;
  autoPost: boolean;
  paused: boolean;
  createdAt: string;
}

export interface RecurringInput {
  id?: Id;
  title: string | null;
  amountMinor: Minor;
  categoryId: Id;
  paidBy: Id;
  scope: Scope;
  frequency: Frequency;
  anchorOn: string;
  endOn: string | null;
  remindDaysBefore: number | null;
  autoPost: boolean;
  /** The first date was already logged as an expense: start from the one after. */
  skipFirst?: boolean;
}

export interface MonthInsights {
  month: string; // yyyy-mm
  view: "us" | "me";
  totalMinor: Minor;
  count: number;
  lastMonthSameDayMinor: Minor; // last month up to the same day of the month
  lastMonthTotalMinor: Minor;
  byPayer: { memberId: Id; minor: Minor }[];
  categories: { categoryId: Id; minor: Minor; count: number }[];
  days: Minor[]; // spend per day, index 0 = day 1, up to today (or month end)
  usualCumulative: Minor[]; // average cumulative of up to 3 previous months, per day of month
  budget: Minor | null;
  daysInMonth: number;
  today: number | null; // day of month if this is the current month
}

export interface PlanInfo {
  plan: "free" | "premium";
  features: string[];
  trialEndsAt: string | null;
  subscription: { status: string; planCode: string; currentPeriodEnd: string | null } | null;
}

export interface NotificationPrefs {
  partnerActivity: boolean;
  budgetAlerts: boolean;
  billReminders: boolean;
  weeklySummary: boolean;
  quietStart: string | null; // "22:00"
  quietEnd: string | null;
}

/** A browser push subscription, as PushSubscription.toJSON() gives it. */
export interface PushKeys {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface Session {
  userId: Id;
  email: string;
}

export class DataError extends Error {
  constructor(public status: 400 | 401 | 402 | 403 | 404 | 409 | 503, message: string) {
    super(message);
  }
}

/** The request never reached the server: no signal, or the phone is offline. */
export class OfflineError extends DataError {
  constructor(message = "You're offline. Check your connection and try again.") {
    super(503, message);
  }
}
