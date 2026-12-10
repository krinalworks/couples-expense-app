# Recon map: couples expense app (installable web app first, store apps later)

Scope: the shared money loop for two people. Either partner logs an expense
in a few seconds, picks who paid, and both phones update. On top of that loop
sit insights (monthly and yearly, who contributed what, categories, trends),
budgets, shared goals and optional settle-up. Groups of 3+, bank sync and
moving money are out of scope.
For: a commercial, multi-tenant product that many couples can sign up for on
their own. India first (INR, UPI, WhatsApp), multi-currency ready.
References: Splitwise (the category leader, built for groups) and Couplesplit
(couples-only, 2026). Also studied: Fairmony, Coupl (India), Honeydue.
Date: 2026-12-10
Product name: not chosen yet (`/replica-brand` names it). Example couple in
this document: Priya and Aarav (made up).

## Scope decisions (agreed)

1. **Platform.** An installable web app (PWA) first: mobile-first, added to
   the Home Screen, and the same app on a laptop. iOS and Android store apps
   come later, wrapping the same code. Both references run on iOS and
   Android. Splitwise also has a web app, and Couplesplit does not. The web
   app cannot offer widgets, and on iPhone it needs Add to Home Screen for
   push. `architecture.md` has the details.
2. **Slice.** One couple, two accounts, one shared space. No groups, no
   friends list, no "simplify debts". With two people there is only ever one
   debt.
3. **Who it is for.** Couples who keep separate bank accounts but share a life:
   live-in, married, engaged, long-distance. It works for any couple, not only
   a man and a woman. Splitting is optional, because many couples who pool
   money want transparency, not IOUs.

## Terms check

- **Splitwise** Terms of Service (last updated 8 Feb 2024, Massachusetts law)
  have no clause against building a competing product or studying the
  service. Using your own Splitwise account to look at flows is fine.
  [3]
- **Couplesplit** Terms (updated 29 Sep 2026, Chilean law) say users "must not
  attempt to reverse-engineer, copy, or misuse the app." This recon used only
  their public website and store listing, never the app. **Do not sign up for
  Couplesplit to study it for this project.** Keep to their public pages. [18]
- Everything here records what the apps do and how users move through them.
  Nothing records their code, assets or copy. The 11 store screenshots in
  `replica/screens/` are layout reference only and never ship.

## Sources

All read on 2026-12-10, at human pace, public pages only.

| # | source | URL | notes |
| --- | --- | --- | --- |
| 1 | Splitwise marketing site | https://www.splitwise.com/ | core vs Pro feature list |
| 2 | Splitwise Pro page | https://www.splitwise.com/pro | Pro features; no price on page |
| 3 | Splitwise Terms of Service | https://www.splitwise.com/terms | no anti-competition clause |
| 4 | Splitwise public API docs | https://dev.splitwise.com/ | data model: user, group, friend, expense, comment, notification, category, currency |
| 5 | Splitwise help: ways to split | https://kb.splitwise.com/balances-and-expenses/what-are-different-ways-i-can-split-an-expense | equal, exact, %, shares, adjustment, reimbursement, itemized |
| 6 | Splitwise help: what is Pro | https://kb.splitwise.com/pro/what-is-splitwise-pro | **free users: 4 expenses a day**; Individual, Duo and Monthly plans |
| 7 | Splitwise help: personal expenses | https://kb.splitwise.com/getting-started/can-i-use-splitwise-to-track-my-personal-expenses | personal expenses get hidden under "show settled expenses" |
| 8 | Splitwise help: totals screen | https://kb.splitwise.com/balances-and-expenses/can-you-explain-the-totals-screen | totals calculated on the device, can differ between users |
| 9 | Splitwise help: recurring | https://kb.splitwise.com/balances-and-expenses/how-can-i-manage-recurring-expenses | can't list all recurring expenses on mobile |
| 10 | Splitwise help: simplify debts | https://kb.splitwise.com/balances-and-expenses/what-is-simplify-debts | per currency; irrelevant for two people |
| 11 | Splitwise help: UPI trial charge | https://kb.splitwise.com/pro/why-was-i-charged-via-upi-during-my-free-trial | UPI AutoPay mandates confuse trial users in India |
| 12 | Splitwise, App Store (US) | https://apps.apple.com/us/app/splitwise/id458023433 | 4.0 from 30K ratings, v26.12.1; full feature list; reviews |
| 13 | Splitwise, App Store (India) | https://apps.apple.com/in/app/splitwise/id458023433 | 4.4 from 13,966 ratings; Pro ₹49 to ₹1,399 |
| 14 | Couplesplit home | https://couplesplit.app/ | positioning, features, pricing, FAQ |
| 15 | Couplesplit features | https://couplesplit.app/features/ | 13 feature areas |
| 16 | Couplesplit pricing | https://couplesplit.app/pricing/ | US$4.99/mo or US$39.99/yr per couple, no free tier |
| 17 | Couplesplit fact sheet | https://couplesplit.app/facts/ | platforms, balance periods, privacy, "not a fit for" |
| 18 | Couplesplit terms | https://couplesplit.app/terms/ | acceptable-use clause (see Terms check) |
| 19 | Couplesplit questions | https://couplesplit.app/questions/ | how they think about fair split, periods, privacy |
| 20 | Couplesplit app comparison | https://couplesplit.app/guides/best-budget-apps-for-couples/ | written by Couplesplit's creator: biased, read as their view |
| 21 | Couplesplit, App Store (US) | https://apps.apple.com/us/app/shared-expenses-couplesplit/id6759464915 | v2.0.2, 1.0 from 3 ratings, full description, version history |
| 22 | Couplesplit, App Store (India) | https://apps.apple.com/in/app/shared-expenses-couplesplit/id6759464915 | ₹499/mo, ₹3,999/yr; 0 ratings in India |
| 23 | Fairmony, App Store | https://apps.apple.com/app/id6758418831 | couples app; free plan 3 shared expenses a day |
| 24 | Coupl, App Store (India) | https://apps.apple.com/in/app/coupl-joint-banking/id6449580815 | Indian joint wallet with RBI-regulated partners: 4.6 from 144 |
| 25 | Honeydue home | https://www.honeydue.com/ | couples app, US bank sync, "choose what you want to share" |

Not used yet: Google Play listings, public walkthrough videos, your own
Splitwise account. A 15-minute click-through of Splitwise with your own
account would sharpen screen states (empty, error, offline) before
`/replica-design`.

## References at a glance

| | Splitwise | Couplesplit | Fairmony |
| --- | --- | --- | --- |
| built for | any group: trips, flatmates, couples | couples only | couples only |
| platforms | iOS, Android, web [12] | iOS 18+, Android 8+, no web [17] | iOS [23] |
| free plan | yes, **4 expenses a day**, ads [6] | none, 14-day trial [16] | yes, **3 shared expenses a day** [23] |
| paid | Pro: US$2.99 to 39.99 / ₹49 to ₹1,399 (store items, periods unlabelled) [12][13]; Duo plan covers 2 [6] | US$4.99/mo, US$39.99/yr, ₹499/₹3,999, one plan per couple [16][22] | US$4.99, US$49.99/yr, covers both [23] |
| split rules | equal, exact, %, shares, adjustment, itemized [5]; default split is Pro [2] | 50/50, fixed %, by income; per-expense override [14] | by income (free), 50/50, custom %, "your treat" [23] |
| private expenses | no: personal expenses get hidden as "settled" [7] | yes: Ours / Mine [14] | yes, premium [23] |
| settle up | record cash or online payment; Venmo/PayPal (US), Paytm (India) [12] | record only, never moves money; monthly / half-month / biweekly periods [17] | record, with history [23] |
| insights | totals, charts by category (Pro) [2][8] | Pulse (vs usual), reports, Monthly Wrapped, projection [15][21] | by category and month (premium) [23] |
| budgets / goals | none beyond charts | shared limits with 80/90/100% alerts; personal savings goals [21] | none listed |
| fast entry | keypad, offline, recurring [12] | auto-capture from Apple Pay / bank notifications, widget [14] | manual, offline [23] |
| India | INR, Paytm, UPI trial billing [11][12] | INR price only | not stated |

What the references show, as single data points. `/replica-entrepreneur`
measures these properly later:

- Splitwise's free daily cap and the delay between entries drive people away.
  A review titled "No longer useful", dated Aug 4 on [12]: *"There is absolutely
  no reason why a free account should be limited on the number of expenses it
  can enter per day, or there to be a delay between entering expenses."*
- Splitwise charts don't say whether a total is ours or mine. "Love it but...",
  10 Aug 2019, on [12]: *"it's not very clear on the charts if the total amount
  shown is the total of what Both people spent (and then split) or if it's
  what I specifically spent"*. Also: *"if I could tap on a section of the pie
  chart and have every transaction that's in that category shown"*.
- Splitwise needs everyone to sign up. A review from 20 Nov 2018 on [12] ends:
  *"My husband and I used to use the app before we got married, but now we
  haven't touched it in years."*
- Couplesplit is new and thin on proof: 3 US ratings, averaging 1.0. Both
  reviews shown describe crashes, which the developer's replies put down to a
  crash right after sign-up in v1.7.0, fixed in 1.7.1 [21]. It has no free
  tier at all [16].

## Core loop

Priya pays ₹640 for groceries, opens the app, types 640, taps Groceries, and
saves. Aarav's phone shows it a second later, and both see the month and the
balance move.

## Proposed improvements over the references

These are the product bets. Each one becomes an `original = no` row in
`features.csv`, so the parity score does not count it. `/replica-entrepreneur`
checks them against real reviews.

1. **Logging is never limited.** Free couples can log unlimited expenses.
   Charge for insight and automation, never for typing in a number. Splitwise
   caps free users at 4 a day [6] and Fairmony at 3 [23].
2. **Three taps to log.** The keypad opens first, the description is optional
   (the category becomes the title), the category is suggested, and the payer
   defaults to whoever is logging. Splitwise's API requires a description [4].
   Quick-add chips for frequent expenses and a home-screen widget make it 2
   taps.
3. **One "For" control instead of split menus.** Us (split by our rule) /
   Me (personal) / Partner (I paid for them) / Treat (I paid, nobody owes).
   The full split editor stays behind "more". This blends Couplesplit's
   Ours/Mine [14] with Fairmony's treat [23].
4. **Splitting is optional.** "Tracking only" mode is for couples who pool
   money. It hides the who-owes-whom card and keeps contribution %, budgets
   and insights. This matches your brief (transparency over IOUs), and no
   reference offers it.
5. **One number for both phones.** Totals and balances are computed on the
   server from the ledger, never on the device. Splitwise's own help says
   totals can differ between users while syncing [8].
6. **Charts that say whose money.** Every chart labels Us or Me, and every
   segment taps through to its expenses (the 2019 review above). Couplesplit
   added tap-through in 2.0.2 [21].
7. **Start alone.** Priya can set up the couple and log expenses before Aarav
   joins. Aarav's profile is a placeholder he claims when he accepts the
   invite, and history carries over. Splitwise supports invited
   (unregistered) users [4].
8. **India first.** INR with lakh/crore grouping (₹1,23,456). Settle through a
   UPI payment link that opens any UPI app (the app never touches the money).
   Invites and settle summaries go out over WhatsApp. EMI (installment)
   purchases are tracked month by month. Splitwise integrates Paytm only [12].
9. **Shared goals.** A goal ("Goa trip ₹60,000 by March") with each partner's
   contributions. Couplesplit's savings goals sit in Mine, its personal space
   (store screenshot 6 and [15]), so shared goals are new.
10. **Safe if you split up.** An unlink flow settles the final balance, gives
    both partners an export, and separates personal data. No reference
    documents what happens to the data.
11. **One subscription per couple.** Both partners get premium when either
    pays, on any phone. All three references do this [6][16][23].
12. **Inclusive profiles.** Gender is optional, with options that include
    non-binary and prefer-not-to-say. It is never used to colour the UI.
    Each partner picks a colour instead. Coupl lists LGBTQ+ couples [24].

## Screens

Tab bar: **Home · Expenses · ＋ · Insights · Plan**. An **Us | Me** switch sits
at the top of Home, Expenses and Insights when personal expenses are on.
Settings opens from the avatar. "Ref" is the reference whose screen it is
closest to (SW = Splitwise, CS = Couplesplit, FM = Fairmony, new = none).

### Account and onboarding

| ID | screen | route / how to reach | purpose | key components | states | ref |
| --- | --- | --- | --- | --- | --- | --- |
| S01 | Welcome and sign in | app launch, signed out | sign up or sign in in one step | Google and email buttons (Apple with the store apps); value line; "add to Home Screen" hint | default, loading, error (provider cancelled, no network) | SW, CS |
| S02 | Verify code | after email entry | 6-digit one-time code | OTP input, resend timer, change email | default, wrong code, expired, too many tries | new |
| S03 | Your profile | first sign-in | name, photo, optional gender, your colour | avatar picker, text field, gender chips, colour swatches | empty, photo uploading, upload failed | SW (custom_picture) |
| S04 | Your partner | after S03 (Partner 1 only) | partner's name, photo, colour (placeholder) | same as S03 | empty, filled | new |
| S05 | How you split | after S04 | default rule: 50/50, by income, custom %, or tracking only | 4 option cards, income fields, live preview "Priya 60% · Aarav 40%" | 50/50 default, income entered, invalid % | CS, FM |
| S06 | Invite your partner | after S05, or later from Home or Settings | send a link, show a code or QR, or skip | share sheet (WhatsApp first), code, QR, "start without them" | not sent, sent (pending), expired, revoked | SW, CS |
| S07 | Join your partner | open invite link, or enter code | accept the invite and claim your placeholder profile | inviter card, profile preview (prefilled), accept / decline | valid, expired, already in a couple, own invite, signed out → S01 | CS |

### Everyday

| ID | screen | route / how to reach | purpose | key components | states | ref |
| --- | --- | --- | --- | --- | --- | --- |
| S08 | Home | tab 1 | this month at a glance, what matters first | Us/Me switch, month total vs budget, pace vs usual mini-chart, balance card, contribution bar (amount and %), quick-add chips, upcoming bills, recent expenses, pending-invite banner | new couple (empty), partner not joined, filled, over budget, tracking-only (no balance card), offline | CS (home), SW (dashboard) |
| S09 | Add / edit expense | ＋ tab, quick-add chip, widget, app shortcut; tap Edit on S12 | log in seconds | amount keypad (focused), currency chip, category chips (suggested first), Paid by toggle (two avatars), For: Us / Me / Partner / Treat, date chip (Today), note, photo, More (split, repeat) | add, edit, saving, saved (toast with Undo), offline (queued), validation (amount 0), duplicate warning | SW (add expense) |
| S10 | Split editor | More → Split on S09 | override the default split for one expense | mode tabs (equal, %, exact, shares), two partner rows, remainder indicator | valid, does not add up, rounding note | SW (split options), CS (override) |
| S11 | Category picker | "All categories" on S09; filters | find any category fast | search, grid by group, recent row, "manage" link | default, search with no result → create | SW |
| S12 | Expense detail | tap any expense | see and change one expense | amount, title, payer, split, For, category, date, note, photo, edit history, comments, Edit, Delete | own, partner's, personal (lock), deleted (Restore), recurring instance, offline | SW (details) |
| S13 | Expenses | tab 2 | daily log of everything | Us/Me/All switch, search bar, filter chips, day headers with day totals, expense rows (payer avatar, category icon, amount), swipe to edit/delete | empty, loading (skeletons), filled, filtered with no result, offline, syncing row | CS (expenses), SW (group list) |
| S14 | Search and filters | search bar or filter chip on S13 | narrow the log | text search, date range, category multi-select, paid by, For, amount range, sort | no filters, active filters (count badge), no result | FM, CS |
| S15 | Balance | balance card on S08 | who owes whom and why | big balance line, period breakdown (this period, last period), "how we got here" list, settle button, settlement history | settled up, Priya owes, Aarav owes, multi-currency, tracking-only (hidden) | CS (balance detail) |
| S16 | Settle up | Settle on S15 | record a payment between partners | amount (all / through last period / other), method (UPI, cash, bank), date, "Pay with UPI" button, note, record | settle all, partial, UPI app opened → confirm on return, no partner UPI ID | CS (settle sheet), SW (record payment) |

### Insights and plan

| ID | screen | route / how to reach | purpose | key components | states | ref |
| --- | --- | --- | --- | --- | --- | --- |
| S17 | Insights: month | tab 4 | understand the month | Us/Me switch, month picker, total and change vs last month, contribution split (amount and %), category donut + list, daily spending chart, month-over-month bars, top expenses | no data, partial month, full month, personal off | CS (reports), SW (charts) |
| S18 | Insights: year | year segment on S17 | the year in one page | year total, monthly bars, contribution by month, top categories, averages | first year (few months), full year | new |
| S19 | Category drill-down | tap a category on S17, S18 or S20 | what is in this category | trend for 6 months, budget line, expense list (tap → S12) | one expense, many, no expenses | CS (2.0.2), SW (spending trends) |
| S20 | Budgets | Plan tab | stay on track together | overall monthly budget ring, category limits with progress bars, alert badges | no budget (set one), on track, warning (80%), over (100%) | CS |
| S21 | Budget editor | add / edit on S20 | set amounts | amount, category, alert thresholds (80/90/100), copy last month | new, edit, invalid amount | CS |
| S22 | Goals | Plan tab | save for things together | goal cards: name, target, date, saved, each partner's share | no goals, active, reached, overdue | CS (personal only) / new |
| S23 | Goal detail | tap goal | progress and contributions | progress ring, needed per month, contributions list, add contribution | new, in progress, reached (celebration), archived | new |
| S24 | Recurring and bills | Plan tab | every repeating cost in one place | list / calendar toggle, next due date, auto-post or remind, mark paid | none, upcoming, due today, overdue, paused | CS (fixed payments), SW |
| S25 | Recurring editor | Repeat on S09, or add on S24 | how and when it repeats | frequency, start, end, remind days before, auto-post toggle | new, edit, ended | SW (repeat), CS |
| S26 | Activity | bell on S08 | what changed and who changed it | feed rows (added, edited with diff, deleted with Restore, settled, rule changed, budget alert, partner joined), read state | empty, unread, read | SW (activity feed) |

### Settings, money and account

| ID | screen | route / how to reach | purpose | key components | states | ref |
| --- | --- | --- | --- | --- | --- | --- |
| S27 | Settings | avatar on S08 | everything else | grouped rows: profile, couple, categories, notifications, security, plan, data, help | partner joined / not joined, premium / free | SW, CS |
| S28 | Profile | S27 | edit me | name, photo, gender (optional), colour, email, UPI ID (optional, for settle links) | default, saving, photo error | SW |
| S29 | Couple settings | S27 | shared rules | couple name, default split (with incomes), settle period, base currency, tracking-only toggle, personal-space toggle, unlink | change pending partner's view (notified), applies from today | CS |
| S30 | Categories | S27, or manage on S11 | shape the category list | reorder, rename, icon, colour, archive, fixed / variable / extra tag | defaults only, custom added, archived | SW, CS, FM |
| S31 | Notifications | S27 | control the pings | per type: partner added/edited/deleted, budget alerts, bill reminders, weekly summary; quiet hours | all on, custom, push permission off (OS prompt) | SW, CS |
| S32 | Security and privacy | S27 | protect a money app | app lock (PIN or passkey on the web; Face ID / fingerprint with the store apps), devices signed in, sign out everywhere, personal-expense visibility | lock off, lock on, biometrics unavailable | CS (Face ID) |
| S33 | Plans | S27, or any premium feature | subscribe once for both | plan cards, what's included, trial, web checkout (UPI AutoPay, cards), manage or cancel, restore purchases (store apps), "covers both of you" | free, trial (days left), premium, partner paid, expired, billing issue | CS, FM, SW |
| S34 | Data | S27 | own your data | export CSV / PDF, import from Splitwise CSV, delete account | idle, exporting, import preview, import done, delete confirm | SW (export), CS (import) |
| S35 | Unlink couple | S29 | end the shared space safely | final balance, settle, export for both, what each keeps, confirm by typing | balance open, settled, partner notified | new |

### Outside the app and later

| ID | screen | route / how to reach | purpose | key components | states | ref |
| --- | --- | --- | --- | --- | --- | --- |
| S36 | Home-screen widget (store apps) | OS widget | add in one tap; month total | month total, budget bar, ＋ button (opens S09) | signed out, empty, filled | CS |
| S37 | Trip / project (phase 2) | Plan tab | a trip with its own budget and currency | budget, currency, per-day spend, own balance, exclude from monthly toggle | planned, active, ended | CS |
| S38 | Monthly recap (could) | push on the 1st, Insights | the month as a short story | 5 to 7 cards: total, top category, who put in what, best day, vs last month; share image | ready, viewed | CS (Monthly Wrapped) |

## Flows

Tap counts are for the happy path from the starting screen. A typed value
counts as one step.

```
F01 Partner 1 signs up and creates the couple
    S01 -> S02 -> S03 -> S04 -> S05 -> S06 -> S08
    happy path: 9 steps (sign in, code, name, photo opt., partner name, split, invite or skip, land)
    edge: Apple/Google returns no name; skips photo; picks "by income" with one
          income empty; closes the app mid-onboarding (resume where left);
          no network at S06 (queue the invite); device in a non-INR locale

F02 Partner 2 joins
    invite link (WhatsApp) -> S07 -> S01 -> S02 -> S07 (claim placeholder) -> S08
    happy path: 5 steps
    edge: link expired or revoked; already in another couple (must leave it
          first); opens own invite; link opened on a desktop (show code +
          store links); no app installed (store -> deep link survives install);
          both partners create separate couples (offer to merge into one:
          later, write it down); Partner 1 deleted the couple meanwhile

F03 Log a shared expense (the core loop)
    S08 ＋ -> S09: type amount -> tap category -> Save -> S08 (partner's S08 updates)
    happy path: 3 taps + amount. Target: under 5 seconds, partner sees it in under 2.
    number to beat: Splitwise 3+ taps + description + amount, description
          required [4][5]; Couplesplit 0 taps when auto-capture is set up [14]
    edge: amount 0 or empty; huge amount (₹10,00,000, confirm); offline
          (queued, syncs later); double tap Save (one expense: idempotency
          key); app killed while saving; both partners log the same bill
          (duplicate hint: same amount, same day, same category); payer is the
          not-yet-joined partner

F04 Log a personal, on-behalf or treat expense
    S09: type amount -> category -> For: Me / Partner / Treat -> Save
    happy path: 4 taps + amount
    edge: personal space turned off in couple settings (hide Me); changing an
          existing shared expense to personal (balance moves, partner notified
          without details)

F05 Split one expense differently
    S09 -> More -> S10: pick %, type 70 -> Done -> Save
    happy path: 5 taps + value
    edge: percentages do not add to 100; exact amounts exceed total; odd paise
          (₹101 split 50/50: who gets the extra paisa, a fixed rule); currency
          other than base

F06 Edit or delete an expense
    S13 -> S12 -> Edit -> S09 (change) -> Save   |   S12 -> Delete -> Undo toast
    happy path: 4 taps (edit), 3 taps (delete)
    edge: both partners edit at once (last write wins + visible edit history;
          or reject stale version); deleting a recurring instance (this one /
          all future); restore from S26 or S12; editing a settled-period
          expense (balance reopens; warn)

F07 Find an expense
    S13 -> type in search, or tap a filter chip -> S14 -> result -> S12
    happy path: 3 steps
    edge: no results; search inside notes and amounts ("640"); filters
          remembered for the session only

F08 Settle up
    S08 balance card -> S15 -> Settle -> S16: Settle all -> Pay with UPI ->
    (UPI app, outside) -> back -> "Did it go through?" Yes -> recorded -> S15 (₹0)
    happy path: 6 taps
    edge: partner has no UPI ID (cash / bank / record only); UPI app returns
          failure or nothing; settle only through last period; partner records
          the same settlement too (duplicate check); settlement deleted
          (balance comes back, partner notified)

F09 Review the month together
    S08 -> Insights tab S17 -> tap a category -> S19 -> tap expense -> S12
    happy path: 4 taps
    edge: first week of the month (compare same day last month, not totals);
          first month ever (no comparison); Us vs Me view; tracking-only couple

F10 Set a budget and get alerts
    Plan -> S20 -> Set budget -> S21: amount -> Save
    happy path: 4 steps; alerts at 80%, 90%, 100% to both partners
    edge: budget changed mid-month; category budgets sum above total budget
          (allowed, show it); alert sent once per threshold per month

F11 Create a shared goal and add to it
    Plan -> S22 -> New goal: name, target, date -> Save -> S23 -> Add
    contribution: amount, who -> Save
    happy path: 8 steps
    edge: target date in the past; contribution larger than what is left;
          goal reached (celebrate, archive); delete a goal with contributions

F12 Add a recurring bill
    S09 -> Repeat -> S25: monthly, remind 2 days before, auto-post on ->
    Save -> appears in S24
    happy path: 6 taps
    edge: 31st of the month (post on the last day in short months); time zone
          of the couple vs phone; partner deletes one instance; pause and
          resume; amount changes from next month only

F13 Change the split rule (for example, after a salary change)
    S27 -> S29 -> split: by income -> update incomes -> Save -> partner notified
    happy path: 5 steps; applies to expenses from today, never rewrites past [23]
    edge: partner disagrees (Couplesplit lets them pause it to talk [21]:
          could); backdated expense added after the change (uses the rule in
          force on its date)

F14 Subscribe once for both
    premium feature -> S33 -> plan -> Razorpay checkout (UPI AutoPay or card)
    -> approve the mandate in the UPI app -> premium for both
    happy path: 4 taps plus the UPI app
    edge: partner on the other platform (entitlement lives on the couple, not
          the store account); payer leaves the couple; refund; India UPI
          AutoPay trial confusion [11]; restore purchases on a new phone

F15 Unlink the couple
    S27 -> S29 -> Unlink -> S35: settle -> export -> type to confirm -> done
    happy path: 6 steps
    edge: open balance (allow unlink without settling, but record the final
          balance in both exports); partner not joined yet (just delete the
          placeholder); subscription on the couple (cancelled at period
          end; the payer can start a new one in a new couple); re-link
          later with someone else (fresh space)

F16 Delete my account
    S27 -> S34 -> Delete account -> confirm -> signed out
    happy path: 4 steps (Apple requires in-app deletion for apps with sign-up)
    edge: still in a couple (unlink first, or delete and leave a "former
          partner" placeholder on shared history); active subscription
          (cancel the Razorpay subscription as part of the deletion)

F17 Log while offline
    S09 offline -> Save -> row shows "waiting to sync" -> back online -> synced
    happy path: same as F03
    edge: partner edits the same expense meanwhile; queued item fails
          validation on the server; days offline (many queued items)

F18 Import history from Splitwise
    S34 -> Import -> pick Splitwise CSV -> preview mapping (people,
    categories) -> Import -> S13
    happy path: 5 steps
    edge: CSV has more than two people (import only rows for the two of you);
          unknown categories (map to Other); currencies mixed; re-import
          (skip duplicates)
```

## Components

| component | variants | states | used on |
| --- | --- | --- | --- |
| Tab bar | 5 items with raised ＋ | default, active, badge | all main screens |
| Amount keypad | numeric with ₹ prefix, decimal, backspace | empty, typing, max length | S09, S16, S21, S23 |
| Money text | large, medium, row, signed (+/−) | positive, negative, zero, hidden (privacy) | everywhere; lakh/crore grouping for INR |
| Category chip | suggested, selected, compact icon-only | default, selected, disabled | S09, S11, S13, S14 |
| Category icon | round with colour, small, large | default, archived | S09 to S19, S30 |
| Avatar | photo, initials with partner colour; pair (overlapping) | default, placeholder (not joined), loading | S03, S04, S08, S09, S12, S15 |
| Payer toggle | two avatars segmented | Priya, Aarav | S09 |
| For selector | Us / Me / Partner / Treat chips | selected, hidden (personal off) | S09, S12 |
| Segmented control | Us / Me / All; Month / Year; List / Calendar | selected | S08, S13, S17, S24 |
| Expense row | default, personal (lock), recurring, with photo, deleted | default, pressed, swiping, syncing, sync failed | S08, S13, S19, S26 |
| Day header | date with day total | today, past | S13 |
| Balance card | owes, owed, settled, multi-currency | default, loading | S08, S15 |
| Contribution bar | two-tone bar with amounts and % | equal, uneven, one partner only | S08, S17, S18 |
| Budget progress | ring (overall), bar (category) | under 80, 80 to 99, 100+ | S08, S20, S19 |
| Goal card | progress ring, partner split | active, reached, overdue | S08, S22, S23 |
| Charts | donut, daily line vs usual, monthly bars | loading, empty, filled, tap-to-select | S08, S17, S18, S19 |
| Month picker | arrows + label, sheet with months | current, past, no data | S13, S17, S20 |
| Bottom sheet | short, tall, full | open, dragging, closing | S09, S10, S14, S16 |
| Search bar | default, with filter count | empty, typing, results | S11, S13 |
| Filter chip | default, active, removable | default, active | S13, S14 |
| Date chip / picker | Today, Yesterday, pick | default, custom date | S09, S14, S16 |
| Toast | success, with Undo, error | showing, dismissed | S09, S12, S13 |
| Banner | invite pending, offline, billing issue, update | info, warning | S08, S33 |
| Empty state | per screen, with one action | default | S08, S13, S17, S20, S22, S24, S26 |
| Skeleton | row, card, chart | loading | S08, S13, S17 |
| Sync badge | on row and in header | synced, waiting, failed (retry) | S08, S13, S12 |
| OTP input | 6 boxes | empty, filled, error | S02 |
| Share card | link, code, QR | default, copied | S06 |
| List row (settings) | navigation, toggle, value, destructive | default, disabled | S27 to S35 |
| Confirm dialog | standard, destructive, type-to-confirm | open | S12, S35, S34 |
| Paywall card | plan option, feature list, trial note | selected, purchasing, error | S33 |
| Activity row | added, edited (diff), deleted (Restore), settled, alert | unread, read | S26 |

## Inferred data model

Money is stored as integer minor units (paise) plus a currency code, never as
floats. Splitwise's API sends amounts as 2-decimal strings [4].

```
User        id, auth identities (apple, google, email), email, phone (later),
            display_name, avatar_url, gender (optional: woman | man |
            non_binary | self_described + text | prefer_not), colour,
            locale, upi_id (optional, private to the couple), created_at
            evidence: Splitwise user (first_name, last_name, email, picture
            small/medium/large, custom_picture, default_currency, locale,
            notification settings) [4]; S03; your brief
            confidence: high (gender, colour, upi_id: new)

Couple      id, name, base_currency (INR), split_mode (equal | income |
            custom | tracking_only), split_ratio_p1 (basis points),
            settle_period (monthly | semi_monthly | biweekly) + anchor_date,
            personal_space_enabled, status (active | unlinked), created_by,
            created_at, unlinked_at
            evidence: Splitwise group (group_type "couple", simplify_by_default,
            invite_link) [4]; Couplesplit household with split rule and
            balance periods [14][17]
            confidence: high

Member      id, couple_id, user_id (null until the partner joins), slot (1|2),
            display_name, avatar_url, colour, monthly_income (minor units,
            optional), joined_at, left_at
            evidence: Splitwise registration_status (unregistered users can be
            on expenses) [4]; Couplesplit income-based split [14]
            confidence: high. Unique (couple_id, slot); a user has at most
            one active membership.

Invite      id, couple_id, token_hash, short_code, created_by, expires_at,
            accepted_by_user_id, accepted_at, revoked_at
            evidence: Splitwise invite_link [4]; Couplesplit invitation links
            open the app [21]
            confidence: medium

Expense     id, couple_id, amount_minor, currency_code, fx_rate_to_base,
            amount_base_minor, title (optional), note, category_id, spent_on
            (date) + spent_at (optional time), paid_by_member_id,
            scope (shared | personal), owner_member_id (personal only),
            split_kind (rule | equal | percent | exact | shares | treat |
            on_behalf), recurring_rule_id, trip_id, goal_id, receipt_path,
            source (manual | quick_add | widget | recurring | import |
            auto_capture), client_id (idempotency), version,
            created_by, updated_by, deleted_by, created_at, updated_at,
            deleted_at
            evidence: Splitwise expense (cost, description, details, date,
            repeat_interval, currency_code, category_id, receipt, payment,
            created_by / updated_by / deleted_by, deleted_at) [4];
            Couplesplit Ours / Mine [14]
            confidence: high

ExpenseShare expense_id, member_id, paid_minor, owed_minor
            evidence: Splitwise users[].paid_share / owed_share / net_balance [4]
            confidence: high. Always two rows for shared expenses. Balance =
            sum(paid - owed) plus settlements. Kept for exact splits and audit.

Settlement  id, couple_id, from_member_id, to_member_id, amount_minor,
            currency_code, method (upi | cash | bank | other), through_date
            (end of the period it closes, optional), note, upi_ref
            (optional), created_by, created_at, deleted_at
            evidence: Splitwise payments (expense with payment: true and
            repayments from / to / amount) [4]; Couplesplit settle all or
            through last month [14]
            confidence: high (separate table is a design choice: architect)

Category    id, couple_id (null = built-in), parent_id, name, icon, colour,
            kind (fixed | variable | extra), sort, archived_at
            evidence: Splitwise categories with parents and an "Other"
            subcategory, expenses must use a subcategory [4]; Couplesplit 70+
            categories, Fixed / Variable / Extra [21]
            confidence: high

Budget      id, couple_id, scope (shared | personal) + owner_member_id,
            category_id (null = overall), month (first day) or repeating,
            amount_minor, alert_thresholds ([80, 90, 100]), alerts_sent
            evidence: Couplesplit shared limits with 80/90/100% notifications [21]
            confidence: medium

Goal        id, couple_id, name, icon, target_minor, currency_code,
            target_date, status (active | reached | archived), created_by
GoalContribution  id, goal_id, member_id, amount_minor, on_date, note
            evidence: Couplesplit savings goals in Mine (screenshot 6, personal
            only); shared goals with contributions are new
            confidence: guess

RecurringRule id, couple_id, template (amount, currency, category, paid_by,
            scope, split), frequency (weekly | fortnightly | monthly |
            yearly), interval_anchor, next_due_on, end_on, remind_days_before,
            auto_post, paused
            evidence: Splitwise repeat_interval (never, weekly, fortnightly,
            monthly, yearly), next_repeat, email_reminder [4][9]; Couplesplit
            fixed payments with calendar and reminders [14]
            confidence: high

Comment     id, expense_id, member_id, body, kind (user | system), created_at,
            deleted_at
            evidence: Splitwise comments, comment_type "System" holds edit
            history ("The cost changed from $6.99 to $8.99") [4]
            confidence: high

Activity    id, couple_id, actor_member_id, type (expense_added |
            expense_updated | expense_deleted | expense_restored |
            settlement_added | settlement_deleted | rule_changed |
            budget_alert | goal_reached | partner_joined | partner_left),
            entity_type, entity_id, diff (json), created_at
ActivityRead member_id, last_read_at
            evidence: Splitwise notification types 0 to 15 (expense added,
            updated, deleted, undeleted, comment added, ...) [4]
            confidence: high. Personal-expense activity is visible only to
            its owner.

Subscription id, couple_id, provider (app_store | play | web), product_id,
            status (trial | active | grace | expired | refunded),
            current_period_end, purchased_by_user_id, original_transaction_id
Entitlement couple_id, feature_key, source (plan | promo | referral), expires_at
            evidence: Couplesplit "one subscription covers both" [16];
            Splitwise Pro Duo [6]; Fairmony [23]
            confidence: high on per-couple; table shape is a guess

Device      id, user_id, platform, push_token, app_version, last_seen_at,
            revoked_at
            evidence: none (standard for push + sign out everywhere)
            confidence: guess

ExchangeRate base, quote, on_date, rate
            evidence: Splitwise Pro currency conversion via Open Exchange
            Rates [12]
            confidence: medium (phase 2)

Trip        id, couple_id, name, currency_code, budget_minor, starts_on,
            ends_on, exclude_from_monthly (phase 2)
            evidence: Couplesplit projects and trips [21]
            confidence: medium
```

Relationships: User 1-0..1 active Member; Couple 1-2 Member; Couple 1-n
Expense, Settlement, Budget, Goal, RecurringRule, Activity, Invite, Category
(custom); Expense 1-2 ExpenseShare (shared) or 1-0 (personal); Expense 1-n
Comment; Goal 1-n GoalContribution; Couple 1-0..1 active Subscription; Couple
1-n Entitlement.

Isolation rule: every table except User, Device and ExchangeRate carries
`couple_id`, and every read and write is checked against the caller's active
membership. Personal rows are also filtered to `owner_member_id`. File storage
(avatars, receipts) is keyed by couple too. A second couple must get nothing
back. `/replica-test` proves it.

## Feature matrix

See `features.csv`. Must: 61, should: 37, could: 30, skip: 8 (136 rows).
89 rows were seen in a reference (`original = yes`, scored by `parity.py`;
43 of them are must-haves). 39 rows are new to this product and tracked but
not scored. Updated after your decisions: the web app and web checkout are
must-haves, the store apps and the widget moved to could. The extra `reference` column says where each row was seen.

## Out of scope (cannot or should not be cloned)

- **Holding or moving money.** Joint wallets, cards and payouts need
  RBI-regulated partners. Coupl runs on a licensed prepaid issuer, an escrow
  bank, BHIM UPI and RuPay [24]. Splitwise Pay runs with a US partner bank (its
  site footer links a Coastal Community Bank privacy policy) [2]. This
  app only records settlements. The UPI link hands off to the partner's own
  UPI app.
- **Bank and card sync.** Splitwise's transaction import is US-only [2].
  Honeydue is known for free US bank linking (per Couplesplit's comparison
  [20]; its homepage [25] does not spell it out). In India this runs through the RBI Account
  Aggregator framework, which needs a regulated partner. Revisit after launch.
- **Groups, friends and simplify debts.** That is Splitwise's whole product,
  not this slice. Simplify debts reroutes payments between many people [10].
  With two people there is only one debt to pay.
- **Venmo, PayPal and Paytm integrations.** These are partner deals. A
  standard UPI payment link covers every UPI app.
- **Their content.** Couplesplit's guides and calculators, Splitwise's press
  quotes, either app's icons, illustrations, category artwork and copy.
- **Their users and ratings.** Splitwise's 30K-rating network is not a
  feature.

## Hard parts

1. **Real-time sync with offline entry on two phones.** Idempotent creates
   (client IDs), visible edit history, a rule for simultaneous edits, and
   totals computed in one place so both phones always agree [8].
2. **The couple lifecycle.** Placeholder partner, invites, claiming, one couple
   per user, unlink, account deletion. Plus airtight isolation between couples
   (row-level rules and storage), and personal rows hidden even from the
   partner.
3. **Money correctness.** Paise as integers, a fixed rounding rule for odd
   splits, split-rule changes that never rewrite history, settlement by
   period, and multi-currency stored with an FX snapshot.
4. **One subscription for two people.** The entitlement lives on the couple.
   Web checkout through Razorpay first. App Store and Play billing join when
   the store apps ship. India's UPI AutoPay mandates complicate trials [11].
5. **Speed of entry in a web app.** Category suggestions and quick-add chips
   work anywhere. Widgets and Face ID need the store apps, and iPhone push and
   durable offline storage need Add to Home Screen. Auto-capture (phase 2) needs Android
   notification access and fragile parsing of Indian bank and UPI messages.
   **To check:** Google Play's current rules on SMS and notification access
   before building it.

## Size

Screens: 38 (about 31 in the first release). Flows: 18. Entities: 20.
Hard parts: realtime + offline sync, couple lifecycle and isolation, money
math, one subscription for two, fast entry inside a web app's limits.

**Size: L (a quarter)** for the must and should rows together. The 61
must-haves alone (many are small) are an upper **M** (6 to 8 weeks) for one
experienced developer working with Claude: auth, couple and invite, add / list / search
expenses, balance and settle, monthly and yearly insights, budgets,
recurring, subscriptions. Auto-capture, trips, receipt OCR and the monthly
recap are phase 2.

## Decisions made (2026-12-10)

1. **Platform:** an installable web app (PWA) first. Store apps later.
2. **Stack:** the default: TypeScript, Next.js, Supabase (see
   `architecture.md`).
3. **Personal space ("Me"):** off until the couple turns it on. Once on,
   private items are hidden from the partner, and the partner sees the
   monthly personal total unless its owner hides it.
4. **Free vs paid, per couple:** unlimited logging, balance, settle,
   search, monthly insights, one overall budget and budget alerts are free.
   Yearly reports, category budgets, goals, recurring, filtered exports,
   multi-currency and receipt photos are premium. Downloading all your own
   data stays free. One subscription covers both partners, with a 14-day
   trial. `/replica-launch` sets the prices.
