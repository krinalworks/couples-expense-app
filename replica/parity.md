# Parity report: couples-expense-app

Build: c5ca873 + this report  Date: 2026-12-10
Compared against: Splitwise and Couplesplit (public store screenshots and help pages only)

## Verdict: not shippable yet

| | score | what it means |
| --- | --- | --- |
| **Features** | **67.9 / 100** | 34 of 43 must-haves done; 9 not done |
| Layout | 17.6 / 100 | screens are arranged differently from both apps (on purpose, see below) |
| Combined (tool's blend) | 57.8 / 100 | |
| Open bugs | none | 4 found by `/replica-test`, all fixed; no S1 or S2 open |

Not shippable because 9 must-have features are not done. Bugs are not what
holds it back. Shippable needs all must-haves, a feature score of 80 or more,
and no open S1 or S2 bugs.

Three more must-haves sit outside the score because neither original has them,
but your plan needs them:
- **Installable web app with an offline shell.** You chose web first, so this
  is the platform itself.
- **Unlink the couple:** settle, export, separate.
- **All recurring expenses in one list.**

## Top five to build next

1. **Installable app and offline logging.** A service worker, the install prompt,
   and an outbox that sends expenses logged without signal later (the database
   side, idempotent client IDs, is done). Unlocks three must-haves.
2. **Recurring expenses and bills.** Weekly to yearly, post or ask first, one
   list, reminders. A whole area at 0 today: 4 features, 1 must.
3. **Push to phones.** The server side is built and tested; it needs #1's service
   worker, a turn-on prompt and the notification settings screen.
4. **Profile photos.** Upload with initials as the fallback. Storage rules are
   already tested. Covers 2 must-haves (onboarding and edit profile).
5. **Finish the partial must-haves, and unlink:** settlement date, a custom date
   range in filters, settle period and currency in couple settings, and the
   unlink flow (S35).

Then the should-haves: custom categories, category budgets, goals, edit history,
receipt photos, Splitwise import.

## By area, weakest first
- expense detail                 0.0  (2 features)
- recurring                      0.0  (4 features)
- security                       0.0  (1 features)
- multi-currency                 0.0  (2 features)
- trips                          0.0  (1 features)
- notifications                 35.7  (4 features)
- categories                    50.0  (3 features)
- privacy                       50.0  (1 features)
- accessibility                 50.0  (1 features)
- budgets                       57.1  (3 features)
- data                          60.0  (3 features)
- add expense                   65.5  (14 features)
- balance                       70.0  (7 features)
- settings                      70.6  (7 features)
- partner linking               75.0  (3 features)
- platform                      75.0  (4 features)
- insights                      84.0  (11 features)
- onboarding                    87.5  (4 features)
- subscription                  90.9  (5 features)
- expenses                      91.2  (6 features)
- auth                         100.0  (1 features)
- sync                         100.0  (1 features)
- activity                     100.0  (1 features)

## Missing, in build order
- [must] add expense: Offline entry that syncs later, no  (idempotent client IDs | Build: Needs the offline outbox (M2 part 2a))
- [must] recurring: Recurring expenses: weekly, fortnightly, monthly, yearly, no
- [must] accessibility: Screen readers, large text and contrast, partial  (Build: No axe violations on built screens; screen-reader walkthrough not done yet)
- [must] balance: Record a settlement: amount, method, date, partial  (Build: Amount, method, note; date is always today)
- [must] expenses: Filter by date range, category, payer and Us/Me, partial  (Build: Category, payer, shared/personal, this month or last 30 days; no custom date range yet)
- [must] notifications: Push when the partner adds, edits or deletes a shared expense, partial  (Web Push; on iPhone only once the app is added to the Home Screen (iOS 16.4+) | Backend: server side done and tested (/api/hooks/activity skips the actor and respects privacy); needs the installable app's service worker and a turn-on prompt)
- [must] onboarding: Profile photo per partner with initials fallback, partial  (Build: Initials avatars only; photo upload needs storage)
- [must] settings: Couple settings: names, default split, period, currency, partial  (Build: Name, split, private expenses; settle period and currency not yet)
- [must] settings: Edit profile: name, photo, colour, partial  (Build: Name, colour, gender; photo needs storage)
- [should] add expense: Attach a receipt photo, no  (premium candidate)
- [should] budgets: Category budget limits, no
- [should] categories: Custom categories: name, icon, colour, no
- [should] data: Import history from a Splitwise CSV, no  (acquisition lever)
- [should] expense detail: Edit history on each expense, no
- [should] multi-currency: Currency per expense, stored with the rate to base currency, no  (schema now, UI later)
- [should] partner linking: Invite links open the app directly (deferred deep link after install), no  (web app first: the link opens the join page at once, nothing to install; deferred deep links matter once the store apps exist)
- [should] recurring: Auto-post a recurring expense or ask first, no
- [should] recurring: Bills calendar with a reminder before each due date, no
- [should] security: App lock with Face ID, fingerprint or PIN, no  (web app: PIN or passkey unlock; Face ID and fingerprint with the store apps)
- [should] balance: Settle everything or only through last period, partial  (Build: Everything or any part; settle-through-period not yet)
- [should] budgets: Budget alerts to both partners at 80, 90 and 100%, partial  (Test: 80/90/100% alerts reach both partners' Activity (F10-H1); phone push waits on the installable app)
- [should] insights: Personal insights visible only to their owner, partial  (Build: Me view shows your part; private items need personal space screens)
- [should] notifications: Notification settings per type, with quiet hours, partial  (quiet hours new | Backend: enforced by the push route; settings screen not built)
- [should] privacy: Personal expenses private to their owner, partial  (off until the couple turns it on (your decision); the partner sees the monthly personal total unless its owner hides it | Build: Private flag and filtering done; switch shown when personal space is on)
- [could] add expense: Apple Pay capture through Shortcuts on iOS, no  (phase 2; less relevant in India where UPI dominates)
- [could] add expense: Auto-capture from bank and UPI notifications on Android, no  (phase 2, needs the Android app; check Google Play SMS and notification access rules first)
- [could] add expense: EMI / installment purchases tracked month by month, no  (EMIs are common in India)
- [could] add expense: Home-screen widget: month total and quick add, no  (needs the store apps; a web app cannot add widgets)
- [could] add expense: Receipt scanning prefills amount and merchant, no  (phase 2; third-party OCR)
- [could] balance: Settlement periods: monthly, twice a month, every two weeks, no
- [could] balance: Share a settle summary to WhatsApp, no
- [could] categories: Subcategories, no
- [could] expense detail: Comments on an expense, no
- [could] insights: Fixed / variable / extra tags on categories, no
- [could] insights: Month-end projection, no
- [could] insights: Monthly recap story, shareable, no  (phase 2)
- [could] multi-currency: Convert balances to the base currency, no
- [could] notifications: Gentle reminder to the partner (please add the cab), no
- [could] notifications: Weekly summary notification, no
- [could] platform: Live Activities and other glanceable surfaces, no  (phase 2, needs the store apps)
- [could] platform: iOS and Android apps, no  (after the web app (your decision): wrap the same app for the stores, with RevenueCat and Sign in with Apple)
- [could] recurring: Suggest a recurring expense when a charge repeats, no
- [could] settings: Hindi and other Indian languages, no  (English first)
- [could] settings: Partner can pause a split change to talk it over, no
- [could] subscription: Invite another couple: both get a free month, no
- [could] trips: Trips with their own budget and currency, no  (phase 2)

## Left out on purpose (not scored)
- Groups of 3+ people and simplify debts: skip: outside the couples slice; with two people there is one debt
- Joint wallet and cards that hold money: skip: needs RBI-regulated partners; this app only records settlements
- Card transaction import: skip: US bank partner; India would need an Account Aggregator partner
- Bank account aggregation: skip: regulated aggregator needed; revisit after launch
- Venmo and PayPal repayment: skip: US partner deals; replaced by a UPI link
- Paytm repayment integration: skip: partner deal; a UPI link covers every UPI app
- Receipt itemization across many people: skip: built for groups; two-person receipts split fine without it
- Guides, calculators and press quotes: skip: their content


## Layout, screen by screen

Each store screenshot was cropped to the phone screen and compared with the
clone at 390×844, with sample data, in the same state. The tool compares where
things are and ignores colour.

| reference screen | clone screen | score | |
| --- | --- | --- | --- |
| Couplesplit Home (Ours) | Home | 23.0 | different |
| Couplesplit Mine view | Insights | 23.3 | different |
| Couplesplit Expenses | Expenses | 14.8 | different |
| Couplesplit Settle sheet | Settle up | 14.5 | different |
| Splitwise balances list | Home | 19.7 | different |
| Splitwise group expenses | Expenses | 20.5 | different |
| Splitwise Add an expense | Add | 16.1 | different |
| Splitwise Record a payment | Settle up | 18.4 | different |
| Splitwise expense Details | Expense detail | 8.4 | different |

**How to read this.** To check the tool, I compared a clone screen with itself
(100) and two different screens of the same reference app (46 and 62). So the
clone is laid out differently from both apps; the tool isn't broken. That's
expected, because the brief asked for a new couples app, not a copy:

- Splitwise is built around groups.
- Couplesplit leads with a chart and has Projects.
- Your app leads with the month's total, the balance and "who paid".

Matching their layouts would only add trade-dress risk. The parts a switcher
needs are all in familiar places: a tab bar with a raised + button, the balance
card on Home, and a dated expense list.

**One layout point worth testing with real users:** on Add, both apps put the
number keypad at the bottom, in thumb reach. Yours puts the amount and keypad
at the top, with category, payer and "for whom" below. Amount-first is
deliberate, but on a tall phone the keypad is a stretch for one hand. Try it
one-handed on a 6.7-inch phone before deciding.

The diff images are in `replica/diffs/` on this machine only. They are kept out
of git because they contain the reference apps' screens and your repository is
public. The clone's own screenshots are in `replica/clone-screens/layout/`.

## Behaviour, flow by flow

Taps are counted from the starting screen on the happy path. Typing an amount
or name isn't a tap.

| flow | the originals | the clone | fix or keep |
| --- | --- | --- | --- |
| F03 log an expense | Splitwise: +, description (required), amount, Save: 3+ taps and a description. Couplesplit: 0 taps once bank auto-capture is set up | + → amount → category → Save: **3 taps, no description needed**. Partner sees it in about 0.2 s | keep: fewer than Splitwise. Auto-capture is a phone-app feature (could, later) |
| F03 double tap Save | not known | one expense (tested) | keep |
| F05 split one differently | Splitwise: equally / exact / % / shares | % or exact amount for this one: 4 taps + value; the usual split is untouched | keep. Shares are less useful for two people |
| F06 delete | Splitwise: trash icon, confirm | Delete → Undo toast, no confirm: 2 taps; restore any time within 30 days | keep: undo is kinder than a confirm |
| F06 both edit at once | Splitwise keeps a change log in comments | the second save is refused: "Aarav changed this a moment ago" (tested) | keep; add edit history (should) |
| F07 search | Splitwise: search is a Pro feature | free; name, note, amount, category name | keep: a selling point |
| F08 settle up | Couplesplit: Settle all / Other amount, date, record. Splitwise: record a payment, plus Venmo/PayPal (US) or Paytm (India) | Settle up → Record: **2 taps**, method chips, part payments; **no date**; no UPI payment link | fix: add a date (must). UPI link (should) |
| F09 review the month | Couplesplit: chart vs usual on Home; tap a category | Insights tab → category → expense: 3 taps; "who paid" in ₹ and % | keep |
| F10 budget | Couplesplit: monthly budget | Plan → Set budget → amount → Save: 3 taps; alerts at 80, 90, 100% in Activity | fix: alerts on phones need push (#3) |
| F13 change the split | Couplesplit: "you split 50/50, by income it would be 30/70" suggestion; partner can pause | Settings → Couple → mode → value → Change split → confirm; applies from today; partner told | keep; the suggestion is a nice extra |
| F14 subscribe | both: store subscriptions in their apps | one plan for both partners, Razorpay UPI AutoPay or card, web checkout | needs your Razorpay test run (manual M-2) |
| F16 delete account | not checked (public pages only) | in the app: type "delete", done (tested) | keep |
| Errors | not observed (public pages only) | every error has a plain message; 0 console errors across 65 tests | keep |
| Remembered between visits | both: signed in, last group | signed in; search and filters reset each visit | keep, by design |
| Emails | Splitwise sends email notifications for new expenses (can be turned off) | sign-in code only; updates go to Activity, and to push once #3 is done | keep: couples don't want an email per coffee |
| Offline | not checked (needs the apps in hand) | not yet: needs #1 | fix (must) |

## Better than the originals?

Not yet. That needs shippable first, then the fixes from `/replica-entrepreneur`.
It already has several things neither app does:
- the keypad opens first and a description is optional
- the partner claims the placeholder on joining and keeps its history
- totals are computed on the server, so they're identical on both phones
- a fixed rule for odd paise
- tracking-only mode for couples who pool their money
- free search
- one subscription for both partners
- deleting your account in the app
- tested data isolation between couples
