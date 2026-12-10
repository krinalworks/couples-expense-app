# Architecture: couples expense app (a rebuild of Splitwise's and Couplesplit's couple features)

Date: 2026-12-10. Reads `recon.md` (screens S01–S38, flows F01–F18) and
`features.csv`. The schema is `schema.sql`, tested by `tests/run.sh`.
Product name: not chosen yet (`/replica-brand`).

## Decisions this plan is built on

| question | your answer | what it means here |
| --- | --- | --- |
| platform | installable web app (PWA) first | one Next.js app, mobile-first, added to the Home Screen; store apps later |
| stack | the default | TypeScript everywhere, Supabase for data, sign-in, realtime and files |
| personal space | off until the couple turns it on | `couples.personal_space_enabled` defaults to false; turning it off never reveals private items |
| pricing | freemium, one subscription per couple | the plan belongs to the couple; a 14-day trial starts with every couple |

## Stack

| layer | choice | why |
| --- | --- | --- |
| web app | Next.js (App Router) + TypeScript | one codebase for the app screens, the landing page and the server routes |
| installable app | Web app manifest + service worker (Serwist) | Home Screen icon, full-screen app, offline app shell, Web Push |
| styling | Tailwind CSS + Radix primitives (shadcn/ui), tokens from `/replica-design` | accessible parts (sheets, dialogs, tabs) without writing them from scratch |
| charts | hand-built SVG (`components/ui/charts.tsx`) | three charts only (daily line, monthly bars, category ranking), each with a tap/keyboard readout and a table view; no chart library to ship or theme |
| client data | TanStack Query, cache saved in IndexedDB; an offline outbox in IndexedDB (Dexie) | instant screens from cache, expenses logged offline go out when the phone is back online |
| database | Supabase Postgres, Mumbai region (ap-south-1) | one database, close to Indian users; row level security does the tenant isolation |
| data access | `supabase-js`: SQL functions (`rpc`) for every write, table reads under row level security; types from `supabase gen types` | no ORM: the money rules live in the database, so both phones always get the same numbers |
| sign-in | Supabase Auth: 6-digit email code and Google | a typed code works inside the installed app (a magic link would open Safari instead). Apple sign-in comes with the store apps |
| realtime | Supabase Realtime, private broadcast channels | "something changed" signals per couple, sent by the database itself |
| files | Supabase Storage, private buckets `avatars` and `receipts` | folders keyed by couple, so the same isolation rule covers files |
| payments | Razorpay Subscriptions (UPI AutoPay and cards, INR) | most Indian customers pay by UPI; AutoPay mandates handle renewals. RevenueCat joins when the store apps ship |
| email | Resend, used as Supabase Auth's SMTP | sign-in codes from your own domain; Supabase's built-in mailer is for testing only |
| push | Web Push (VAPID) with the `web-push` library, from a Next.js route | works on Android, desktop, and iPhone once the app is on the Home Screen (iOS 16.4+) |
| jobs | `pg_cron` inside Supabase for data jobs; Vercel Cron for one daily housekeeping route | recurring expenses and alerts run next to the data; no extra worker to host |
| hosting | Vercel, server functions in Mumbai (`bom1`) | preview deploys per branch; needs the Pro plan for a commercial product |
| monitoring | Sentry (errors), PostHog (product analytics) | free tiers cover launch |
| tests | SQL tests in `tests/` (186 checks today), Playwright end-to-end tests in `/replica-test` | the money and privacy rules are proven in the database, the screens in a browser |

Not used, on purpose: microservices, a separate API server, an ORM, Redux,
GraphQL. One database, one app.

Repository layout for `/replica-build`:

```
app/(marketing)/          landing, pricing, legal pages (server-rendered)
app/(app)/                the app screens S01–S35 (client components, work offline)
app/api/                  the 9 server routes below
app/auth/callback/        Google sign-in return
components/               parts from /replica-design
lib/supabase/             browser and server clients, generated database types
lib/money.ts              paise <-> display, Intl.NumberFormat('en-IN') for ₹1,23,456
lib/offline/              outbox, cache persistence, sync on focus
supabase/migrations/      0001_init.sql = replica/schema.sql
supabase/tests/           = replica/tests (run in CI against Postgres 16)
public/manifest.webmanifest, icons, service worker
```

Secrets (server only): Supabase service role (secret) key, Razorpay key
secret and webhook secret, VAPID private key, push hook secret (also stored
in Supabase Vault), cron secret. Public: Supabase URL and anon (publishable)
key, Razorpay key id, VAPID public key.

## Schema

Tables: 26. Access rules: Postgres row level security on every table, plus
SQL functions for every write. 31 functions are callable from the app.
Full SQL in `schema.sql` (about 2,300 lines).

| group | tables |
| --- | --- |
| people and couples | `profiles`, `couples`, `members` (always two per couple; slot 2 is a placeholder until the partner joins), `split_rules` (history of the default split), `invites`, `invite_attempts` |
| money | `category_templates`, `categories`, `expenses`, `expense_shares`, `settlements`, `recurring_rules`, `recurring_reminders_sent` |
| planning | `budgets`, `budget_alerts_sent`, `goals`, `goal_contributions` |
| activity and notifications | `activity`, `activity_reads`, `push_subscriptions`, `notification_prefs` |
| billing | `plan_features`, `subscriptions`, `entitlement_grants`, `billing_events` |
| server only | `app_config` |

How the access rules work:

- **Reads.** A signed-in user can select rows of their one active couple
  only. A private personal expense is visible to its owner only, and so is
  its activity and its realtime event.
- **Writes.** The app cannot insert, update or delete money tables directly.
  Every write is a `SECURITY DEFINER` function with a pinned `search_path`. It
  checks the caller's membership itself, computes splits on the server and
  writes everything in one transaction. Only three tables accept direct
  writes, each limited to the user's own rows: push subscriptions,
  notification preferences and activity read markers.
- **Cross-couple links are impossible.** Composite foreign keys
  (`(member_id, couple_id)`, `(category_id, couple_id)`, ...) mean an expense
  cannot point at another couple's member or category, even through a bug in
  a function.
- **Files.** Paths start with the couple id (`{couple_id}/members/...`), and
  the storage rules compare that folder with the caller's couple. Uploading a
  receipt also needs premium.
- **Realtime.** Topics `couple:{id}` (both partners) and `member:{id}` (one
  partner) are private. A rule on `realtime.messages` lets a user join only
  their own topics.
- **New tables start closed.** The schema turns off Supabase's default grant
  of new tables and functions to the app roles. Any later migration has to
  open a new table on purpose, with its own row level security policy.

The money rules:

```sql
-- money is whole paise plus a currency; never floats
amount_minor bigint, currency char(3), fx_rate numeric(20,10), amount_base_minor bigint

-- the person who paid absorbs the odd paisa:   ₹100.01 split 50/50
--   payer owes 50.01, partner owes 50.00        (tests 4.1, 8.6, 8.7, 8.11)

-- a new default split starts today or later; past expenses keep their shares,
-- and a backdated expense uses the rule that was in force on its date  (8.1–8.5)

-- shared expenses have exactly two share rows adding up to the amount,
-- enforced by a deferred constraint trigger                         (16.1–16.4)
```

What the tests prove (`tests/run.sh`, 186 checks, all passing). I also ran
them against two deliberately broken copies of the schema: opening expenses
to everyone failed 9 checks, and rounding the wrong way failed 6.

| area | examples |
| --- | --- |
| isolation | couple B cannot read, search, edit, delete, settle in or get insights from couple A; cannot use A's members or categories; cannot listen on A's channel; cannot touch A's files |
| privacy | a partner cannot see, find, edit or delete the other's private expense, its activity or its realtime event; turning the personal space off reveals nothing |
| money | rounding, every split kind, rule history, multi-currency, tracking-only couples, balances always summing to zero |
| safety | replayed saves and settlements stored once; a stale edit is refused (409); deleted expenses restorable for 30 days |
| invites | link and code; wrong codes rate limited (10 per 15 minutes); used links dead |
| plans | trial = premium; expiry and halted payments fall back to free; a partner's subscription covers both |
| jobs | recurring catch-up posts each missed date once; 31 Jan → 28 Feb → 31 Mar; reminders and budget alerts fire once |
| lifecycle | unlink locks both partners out; data purged after 30 days; account deletion closes the couple |

## API

Three kinds of route:

- **SQL functions**, called from the browser with `supabase.rpc(name, args)`:
  `POST /rest/v1/rpc/{name}`. The user's session token goes with every call.
  Errors come back as HTTP status codes: 400 bad input, 401 not signed in,
  402 premium needed, 403 not your couple, 404 not found or private, 409
  conflict.
- **Table reads** under row level security: `GET /rest/v1/{table}`.
- **Next.js server routes** for anything that needs a secret: Razorpay, Web
  Push, the service role.

Count: 31 SQL functions + 9 server routes = **40 routes**, plus table reads.

| method path | does | who | input | output | flow |
| --- | --- | --- | --- | --- | --- |
| `POST /auth/v1/otp` (supabase-js `signInWithOtp`) | email a 6-digit code | anyone | email | — | F01, F02 |
| `POST /auth/v1/verify` (`verifyOtp`) | check the code, start a session | anyone | email, code | session | F01, F02 |
| `GET /auth/callback` | finish Google sign-in, set the session cookie | anyone | OAuth code | redirect to S03 or S08 | F01, F02 |
| `rpc/create_couple` | couple, both member rows, first split rule, 30 categories, 14-day trial | signed in, not in a couple | name?, me {name, colour, gender?}, partner {...}, split {mode, bps or incomes} | couple id | F01 |
| `POST /storage/v1/object/avatars/{couple}/members/{member}.webp` | upload a photo, resized on the phone first | member | image ≤ 2 MB | path | F01 |
| `rpc/update_member` | name, photo, colour, gender; the partner's too until they join | member | member id, fields | member | F01, S28 |
| `rpc/create_invite` | new link token and 6-character code, 7 days; replaces an open one | member, partner not joined | couple id | token (shown once), code, expiry | F01 |
| `rpc/revoke_invite` | cancel the open invite | member | couple id | — | F01 |
| `rpc/preview_invite` | inviter's name and photo for the join page | anyone, with the link token | token | inviter card | F02 |
| `rpc/accept_invite` | claim the placeholder partner; history carries over | signed in, not in a couple | token or code, profile | {ok, reason?, couple id} | F02 |
| `GET /rest/v1/categories` | the couple's categories | member | — | rows | F03 |
| `rpc/save_expense` | create (by client id, safe to replay) or edit (by id and version) an expense with its shares | member | couple id, client id, amount, currency?, rate?, category?, date?, payer?, scope (shared or personal), private?, split kind and params?, note?, receipt path? | the expense | F03, F04, F05, F06, F17 |
| realtime `couple:{id}`, `member:{id}`, event `activity` | tells the other phone what changed (ids only, no amounts) | member | — | {activity id, type, entity} | F03 |
| `rpc/delete_expense` | soft delete; Undo restores | member (private: owner) | id | the expense | F06 |
| `rpc/restore_expense` | undo a delete within 30 days | member (private: owner) | id | the expense | F06 |
| `rpc/list_expenses` | daily log, search (text, notes, exact amount), filters, keyset paging | member | couple id, q?, from?, to?, categories?, payer?, scope?, include deleted?, limit, cursor? | expenses | F07 |
| `GET /rest/v1/member_balances` | who owes whom right now | member | — | two rows summing to zero | F08 |
| `rpc/balance_through` | the balance counting expenses up to a date | member | couple id, date | two rows | F08 |
| `rpc/period_bounds` | start and end of the settle period around a date | member | couple id, date | dates | F08 |
| `rpc/record_settlement` | record a payment between partners (safe to replay) | member | couple id, client id, from, to, amount, method, date?, through date?, UPI ref? | settlement | F08 |
| `rpc/delete_settlement` | remove a mistaken settlement | member | id | — | F08 |
| (no route) UPI link | `upi://pay?pa=…&pn=…&am=…&cu=INR&tn=…` built on the phone from the partner's UPI ID; a QR on desktop | — | — | opens any UPI app | F08 |
| `rpc/insights_month` | everything S08 and S17 draw: total, last month to the same day, categories, days, who paid what (amount and %), budget, partner's personal total if shared | member | couple id, month, view (us, me, all) | json | F09 |
| `rpc/insights_year` | S18: months, categories, contributions | member, premium | couple id, year, view | json | F09 |
| `GET /rest/v1/activity` | the feed (S26) | member | — | rows | F09 |
| `rpc/set_budget` | overall budget (free) or a category budget (premium) from this month on | member | couple id, category?, amount, alert thresholds? | budget | F10 |
| `rpc/clear_budget` | stop a budget from this month | member | couple id, category? | — | F10 |
| `rpc/save_goal` | create or edit a goal | member, premium | couple id, id?, name, target, date? | goal | F11 |
| `rpc/add_goal_contribution` | add (or withdraw) money; marks the goal reached | member, premium | couple id, goal, client id, member?, amount | contribution | F11 |
| `rpc/delete_goal_contribution` | remove a contribution | member | id | — | F11 |
| `rpc/save_recurring_rule` | create or edit a repeating expense or bill | member, premium | couple id, id?, amount, frequency, first date, end?, remind days?, auto-post?, split... | rule | F12 |
| `rpc/set_recurring_paused` | pause or resume | member (private: owner) | id, paused | — | F12 |
| `rpc/delete_recurring_rule` | stop it; posted expenses stay | member (private: owner) | id | — | F12 |
| `rpc/set_split_rule` | new default split from today (or a later date); never rewrites the past | member | couple id, mode, bps or incomes, from? | rule | F13 |
| `rpc/couple_features` | plan, features, trial end, for gating screens | member | couple id | json | F14 |
| `POST /api/billing/checkout` | create a Razorpay subscription for the couple (refused if one is active) | member | plan code | subscription id and key for Razorpay Checkout | F14 |
| `POST /api/billing/cancel` | cancel at the end of the paid period | member | — | new status | F14, F15 |
| `POST /api/webhooks/razorpay` | update `subscriptions` from Razorpay events | Razorpay (signature checked) | event | 200 | F14 |
| `rpc/unlink_couple` | close the shared space for both partners; purge after 30 days | member | couple id | — | F15 |
| `GET /api/export` | CSV of everything you can see; filters are premium | member | from?, to?, filters? | CSV file | F15, F16, S34 |
| `POST /api/account/delete` | cancel the subscription, close the couple, delete the account | signed in | confirmation | — | F16 |
| `POST /api/import/splitwise` | read a Splitwise CSV export, match names to partners, save through `save_expense` with stable client ids | member | CSV, name mapping, preview or commit | preview rows, or counts | F18 |
| `rpc/update_couple` | couple name, time zone, settle period | member | fields | couple | S29 |
| `rpc/set_personal_space` | turn the private "Me" space on or off | member | couple id, on/off | — | S29 |
| `rpc/save_category`, `rpc/archive_category` | custom categories; "Other" cannot be archived | member | fields / id | category | S30 |
| `POST /rest/v1/push_subscriptions`, `notification_prefs`, `activity_reads` | the user's own push endpoints, notification settings, read marker | signed in, own rows | — | — | S31, S26 |
| `POST /api/hooks/activity` | turn an activity row into Web Push messages | the database (shared secret) | activity id | — | all |
| `GET /api/cron/daily` | housekeeping (below) | Vercel Cron (secret) | — | — | — |

**Webhooks in:** Razorpay `subscription.*` events (authenticated, activated,
charged, pending, halted, paused, resumed, cancelled, completed). Checked
with an HMAC-SHA256 signature over the raw body. Each event is stored once in
`billing_events` (unique on provider and event id), so a repeated delivery
does nothing. The couple id travels in the subscription's `notes`.

**Webhooks out:** none to third parties. Inside the product, every
`activity` row makes the database call `/api/hooks/activity` through
`pg_net`, with a secret kept in Supabase Vault. That route skips the person
who acted. It respects private items, each user's notification settings and
quiet hours (in the couple's time zone), and sends Web Push to each of the
user's devices. Devices that answer 404 or 410 are removed.

**Jobs:**

| name | schedule (UTC) | what it does |
| --- | --- | --- |
| `post-due-recurring` (pg_cron) | every 15 minutes | posts every due recurring expense, catching up missed dates; a bill set to "ask first" makes a `bill_due` item instead; skips couples whose premium lapsed |
| `bill-reminders` (pg_cron) | hourly at :07 | reminders N days before a bill, once per due date |
| `weekly-summary` (pg_cron) | Monday 03:30 (09:00 IST) | last week's shared spending against the usual week, for linked couples |
| `daily-cleanup` (pg_cron) | 21:45 (03:15 IST) | expire invites, purge expenses deleted 30+ days ago, purge couples unlinked 30+ days ago, trim invite attempts |
| `/api/cron/daily` (Vercel Cron) | 22:30 (04:00 IST) | reconcile subscriptions with Razorpay (missed webhooks), delete storage folders of purged couples, drop dead push endpoints |

## The parts that bite

- **Time zones.** An expense's `spent_on` is the date the person saw, in the
  couple's time zone (Asia/Kolkata by default; India has no daylight saving).
  "Today", month boundaries and budget months use `couple_today()`. The app
  always sends the date it shows, so travel abroad does not move expenses.
  Cron runs in UTC, and 09:00 IST is 03:30 UTC.
- **Idempotency.** The phone creates a `client_id` for every expense,
  settlement and goal contribution, so replays from the offline queue or a
  double tap store one row. A recurring expense's id is derived from the
  rule and the date, so a job that runs twice posts once. Razorpay webhooks
  are deduplicated by event id. Budget alerts and bill reminders have unique
  keys.
- **Races.** If both partners edit the same expense, the second save gets
  409 (`version` check), and the app shows "Aarav changed this", with
  "keep mine" and "use theirs". Two people taking the same invite: the row
  is locked, and one wins. Two subscriptions for one couple: checkout
  refuses while one is active. Recurring jobs lock rules with `skip locked`.
- **Money.** Integers only. The payer absorbs the odd paisa. Split rule
  changes start today or later. Foreign expenses store their rate and the
  rupee amount at the time, and balances are kept in rupees. **Exchange
  rates:** premium needs a rates source (a public FX API with your own key,
  cached daily), and the user can always type the rate.
- **Rate limits.** Invite codes: 10 wrong tries per 15 minutes. Sign-in
  codes: Supabase Auth's per-email and per-IP limits (set them in the
  dashboard). Push: one message per activity, with no fan-out beyond two
  people.
- **File size.** Photos are resized on the phone before upload (avatars
  512 px, receipts about 1600 px, WebP). The buckets reject avatars over
  2 MB and receipts over 5 MB, and accept images only.
- **Search.** A trigram index on title plus note makes partial, any-case
  matches fast. A number like "640" also matches the amount ₹640.00. Wildcards
  typed by the user are treated as text. Pages use keyset paging, so new
  expenses don't shift them.
- **Realtime.** Events carry ids, never amounts, and the phone refetches
  through row level security. Missed events don't matter, because the app
  refetches when it reconnects or comes back to the foreground. Realtime
  Authorization (private channels) must be switched on in the Supabase
  project. Check the plan's concurrent-connection limit before launch.
- **Offline.** The service worker caches the app shell. Screens read the
  saved query cache. New expenses go to the outbox, show as "waiting to
  sync", and send when the phone is online again: on the `online` event, on
  app focus and on start. iPhone has no background sync for web apps, so
  sending happens when the app is open. Offline edits carry their version,
  so a conflict shows the 409 screen rather than silently overwriting.
- **iPhone web-app limits.** Push needs the app on the Home Screen (iOS
  16.4+). Safari can clear a website's stored data after 7 days without a
  visit, and Home Screen apps are exempt, so the app asks people to install
  early (S01, S08 banner). Magic links would open Safari, not the installed
  app, so sign-in uses typed codes. Test Google sign-in inside the installed
  app on a real iPhone; the email code is the fallback.
- **Email deliverability.** Sign-in codes come from your own domain through
  Resend, with SPF, DKIM and DMARC records (`/replica-deploy` sets them up).
- **Multi-tenancy.** Row level security, composite foreign keys, membership
  checks inside every write function, folder rules on files, private
  realtime topics, and new tables closed by default. The SQL tests run every
  isolation case. Run them in CI on every migration.
- **Unlinking and deletion.** Unlinking closes the space for both partners,
  after each downloads an export (free, always). The data is purged 30 days
  later, and the daily route removes their files. Deleting an account
  cancels the subscription, closes the couple and deletes the sign-in
  (cascading profile, devices and settings). Billing records stay, without a
  couple id, for tax. India's DPDP Act 2023 applies (notice, consent,
  deletion on request, breach reporting). Get a legal check before launch.
- **Payments in India.** Razorpay subscriptions need a plan and a total
  number of billing cycles, so set a long one. The 14-day trial is the app's
  own, with no card needed, and checkout happens at conversion. While a
  payment is being retried (`pending`), the couple keeps premium, plus 3
  days of grace after the period ends. RBI rules require a notice before each
  AutoPay debit; Razorpay sends it. Prices will need GST; check the rate and
  invoicing with an accountant.
- **Store apps later.** Wrapping the web app for the App Store risks Apple's
  "minimum functionality" rule unless it adds native value (widgets, push,
  Face ID). Offering Google sign-in there brings Apple's login rule
  (guideline 4.8). Store purchases go through RevenueCat into the same
  `subscriptions` table, so the couple keeps one plan.

## Build order

**M0, setup (1–2 days).** Next.js app with the manifest, service worker and
install prompt. Supabase project in Mumbai, with `schema.sql` applied as
migration 0001 and types generated. CI runs `tests/run.sh` and the build.
Sentry. Vercel preview deploys.

**M1, vertical slice: two phones, one couple, one expense (about 1 week).**
- Screens: S01 (email code only), S02, S03 (name only), S04, S05 (50/50
  only), S06 (link only), S07, S09 (amount, category, payer), S08 (month
  total, balance, recent list), S13 (plain list).
- Tables: profiles, couples, members, split_rules, invites, categories,
  expenses, expense_shares, activity.
- Routes: OTP and verify, create_couple, create_invite, preview_invite,
  accept_invite, save_expense, list_expenses, member_balances, realtime
  `couple:{id}`.
- Done when Priya logs ₹640 on her phone and Aarav's screen shows it within
  two seconds, with the balance moved on both.

**M2, must-haves, in parts:**

| part | screens | features | tables | routes |
| --- | --- | --- | --- | --- |
| 2a logging done right | S09 full (For: Us / Me / Partner / Treat, date, note), S10, S11, S12 | three-tap logging, split overrides, rounding, offline outbox, edit with conflicts, delete with Undo, restore | expense_shares, activity | save_expense, delete_expense, restore_expense |
| 2b onboarding complete | S01 Google, S03 photo and gender, S05 all modes, S06 code and QR, S07 states | photos, split by income, placeholder partner, one couple per account | invites, invite_attempts, split_rules | update_member, revoke_invite, storage avatars |
| 2c find | S13 filters, S14 | search by text and amount, filters, day totals | — | list_expenses |
| 2d balance and settle | S15, S16 | live balance, settle with UPI link, history | settlements, member_balances | record_settlement, delete_settlement, balance_through, period_bounds |
| 2e insights | S08 full, S17, S18, S19 | month and year, who paid what in ₹ and %, categories, daily chart, month vs month, Us/Me labels | — | insights_month, insights_year |
| 2f budget and repeating costs | S20, S21 (overall), S24 (list), S25 | monthly shared budget, alerts at 80/90/100%, recurring expenses (weekly to yearly) in one list | budgets, budget_alerts_sent, recurring_rules | set_budget, clear_budget, save_recurring_rule, set_recurring_paused, delete_recurring_rule, `post-due-recurring` job |
| 2g notifications | S26, S31 | activity feed, Web Push when the partner adds, edits or deletes | push_subscriptions, notification_prefs, activity_reads | /api/hooks/activity |
| 2h settings and data | S27, S28, S29, S30, S34, S35 | profile, couple settings, split changes from today with partner notified, incomes, categories, unlink, delete account, CSV download | — | update_couple, set_split_rule, set_personal_space, save_category, archive_category, unlink_couple, /api/export, /api/account/delete |
| 2i plans and billing | S33 | one subscription for both, web checkout, plan gating, unlimited free logging | plan_features, subscriptions, entitlement_grants, billing_events | couple_features, /api/billing/*, /api/webhooks/razorpay, /api/cron/daily |
| 2j quality | all | accessibility (screen readers, large text, contrast), ₹1,23,456 grouping, installable app | — | — |

**M3, should-haves.** Bills calendar with reminders and "ask first" (S24
calendar view, `bill-reminders` job). Goals (S22, S23). Category budgets.
Receipt photos (storage `receipts`).
Smart category suggestion, quick-add chips, duplicate hint. Edit history on
S12. Personal space and private items, personal insights. Multi-currency.
Pace against usual. Splitwise CSV import (F18). Trial. App lock (PIN or
passkey). Signed-in devices. Dark mode. Resume onboarding.

**M4, could-haves.** Store apps (wrap the web app, add widgets S36, Face ID,
RevenueCat, Sign in with Apple). Trips (S37). Monthly recap (S38). Receipt
scanning. Natural-language entry. Auto-capture on Android. Hindi. Phone
sign-in (needs DLT registration for SMS in India). Comments. Referral month.

**M5, fixes from `/replica-entrepreneur`.** After it reads the reviews. The
12 product bets in `recon.md` are already in M1–M3; the review findings will
confirm, reorder or add to them.
