# Test plan: couples-expense-app

Build: c5ca873  Date: 2026-12-10  Env: local Supabase (CLI 3.6.0) + `next start`, phone viewport 412×915, time zone Asia/Kolkata

Run it:

```bash
npx supabase start && npm run build
set -a; . ./.env.local; set +a; npx playwright test
```

Every spec fails on a console error, an uncaught page error or any 5xx response
(`e2e/specs/fixtures.ts`). Screens get an axe scan (WCAG 2.1 A and AA). Each test
makes its own couple, so tests run in parallel and never share data.

**Result: 65 cases automated, 65 passed, 0 failed** (two full runs in a row, about 27 s each).
The older scripts still pass too: `e2e/backend-loop.mjs`, `e2e/isolation.mjs`, `e2e/routes.mjs`.

## Automated cases

| case | flow | type | steps | expected | auto | result |
| --- | --- | --- | --- | --- | --- | --- |
| F01-H1 | F01 sign up, create couple | happy | email → code from mailbox → your name → partner's name → half each → Start without them | Home with both names, couple in DB | e2e | pass |
| F01-N1 | | negative: wrong code | enter 000000 | "That code didn't work" style message, still on verify | e2e | pass |
| F01-N2 | | negative: invalid email | type "not-an-email", Send | refused before sending, stays on Welcome | e2e | pass |
| F01-E1 | | edge: empty, long, emoji names | blank name; 60 chars; "Zoë 🌸 Ñandú-Ramírez" | blank refused; capped at 40; emoji kept to Home | e2e | pass |
| F01-E2 | | edge: refresh and back mid-setup | reload on partner step, then Back | stays in setup, first name kept | e2e | pass |
| F01-E3 | | edge: income split, one income empty | By income, fill one income only | Next disabled; with both, 80/20 stored | e2e | pass (was BUG-001) |
| F01-E4 | | edge: already signed in | open / | lands on Home | e2e | pass |
| F02-H1 | F02 partner joins | happy | partner opens link, signs in, joins | both see each other live, invite banner goes | e2e | pass |
| F02-E1 | | edge: revoked link | open a revoked link | clear message and the code box | e2e | pass |
| F02-E2 | | edge: already in a couple | join another couple's link | refused with reason | e2e | pass |
| F02-E3 | | edge: own invite | open your own link | says it's your own invite | e2e | pass |
| F02-E4 | | edge: refresh invite screen | reload /setup/invite | same code shown | e2e | pass |
| F02-N1 | | negative: guessing codes | 10 wrong codes | "Too many tries" | e2e | pass |
| F03-H1 | F03 log shared expense | happy | Priya: ₹640, Groceries, Save; Aarav's phone open | Aarav sees "You owe Priya ₹320" within 2 s; shares 320/320 | e2e | pass |
| F03-E1 | | edge: empty input | Save with no amount, then no category | both explained, nothing stored | e2e | pass |
| F03-E2 | | edge: double tap Save | double click Save | one expense | e2e | pass |
| F03-E3 | | edge: very large amount | ₹10,00,000 Rent | stored exactly, Indian grouping | e2e | pass |
| F03-E4 | | edge: emoji, accents, long name | "Café ☕ crème brûlée", 100 chars | capped at 80; shown as typed | e2e | pass |
| F03-E5 | | edge: payer not joined yet | Paid by Aarav before he joins | balance flips, payer stored | e2e | pass |
| F03-E6 | | edge: time zone | Yesterday at 02:00 IST (20:30 UTC) | stored on the IST date | e2e | pass |
| F04-H1 | F04 personal, for partner, treat | happy | Me + Private, ₹999 Gifts | partner can't see it; balance untouched | e2e | pass |
| F04-H2 | | happy: treat | ₹1,500 Treat | nobody owes | e2e | pass |
| F04-H3 | | happy: for partner | ₹700 for Aarav | he owes ₹700 | e2e | pass |
| F04-E1 | | edge: private space off | choose Me | no Private switch | e2e | pass |
| F05-H1 | F05 split one differently | happy | ₹1,000, 70% for this one | 700/300 stored, usual rule still 50/50; sheet passes axe | e2e | pass (was BUG-004) |
| F05-N1 | | negative: over 100% | 130% | Done disabled | e2e | pass |
| F05-E1 | | edge: odd paise | ₹101.01 equal | shares add up to 10101, partner 5050 | e2e | pass |
| F06-H1 | F06 edit or delete | happy: edit | Priya changes ₹400 → ₹600 | Aarav's balance updates live to ₹300 | e2e | pass |
| F06-E1 | | edge: two people edit at once | Aarav saves first, then Priya | Priya told "Aarav changed this a moment ago"; Aarav's change kept | e2e | pass |
| F06-H2 | | happy: delete + undo | Delete expense, Undo in toast | expense back | e2e | pass (was BUG-003) |
| F06-E2 | | edge: deleted record, old link | open deleted expense, Restore | restored | e2e | pass |
| F06-E3 | | edge: opened from a link | open detail directly, Back | stays in the app | e2e | pass (was BUG-003) |
| F06-N1 | | negative: id doesn't exist | open a made-up id | "Can't find this expense" | e2e | pass |
| F07-H1 | F07 find | happy + empty | search "pizza", "640", "subscriptions", nonsense | right rows each time; empty state; axe | e2e | pass (was BUG-002) |
| F08-H1 | F08 settle up | happy | Aarav records ₹500 | both square, live | e2e | pass |
| F08-E1 | | edge: part payment, too much | ₹600 of ₹500; then ₹200 | refused; then ₹300 left | e2e | pass |
| F08-E2 | | edge: double tap Record | double click | one settlement | e2e | pass |
| F09-H1 | F09 insights | happy | ₹3,000 by Priya, ₹1,000 by Aarav | "You paid ₹3,000 (75%), Aarav paid ₹1,000 (25%)"; category drill-down | e2e | pass |
| F09-E1 | | edge: empty month | new couple opens Insights | "Nothing in …" | e2e | pass |
| F10-H1 | F10 budget | happy | set ₹10,000; ₹8,500 spent | "80% of the monthly budget used" in partner's Activity | e2e | pass |
| F10-N1 | | negative: zero budget | ₹0 | refused, nothing stored | e2e | pass |
| F13-H1 | F13 change usual split | happy | 60/40 from today | new expense 60/40, old stays 50/50, partner told | e2e | pass |
| F14-H1 | F14 plans | happy | open Plans | Free vs Premium lists, axe | e2e | pass |
| F14-N1 | | negative: no payment keys | POST checkout | 503, no crash | e2e | pass |
| F16-H1 | F16 delete account | happy | type "delete" | account gone from auth; back to Welcome | e2e | pass |
| SEC-N1 | security | negative: signed out | open 6 app screens | all go to Welcome | e2e | pass |
| SEC-N2 | | negative: other couple's data | open their expense link | not found, nothing shown | e2e | pass |
| SEC-N3 | | negative: no couple | signed in, no couple, open Home | sent to setup | e2e | pass |
| SEC-N4 | | negative: export signed out | GET /api/export | 401 or 403 | e2e | pass |
| A11Y ×15 | every screen | screen reader labels, mobile width | 14 screens + detail + edit, real data | 0 axe violations, no sideways scroll, no console errors | e2e | pass |
| smoke | | | injected session | Home loads | e2e | pass |

Also covered by the earlier scripts, still passing: 18 tables and 14 functions refuse
another couple (`isolation.mjs`); webhook signatures, replays and order, checkout
guards, export, push routing, cron (`routes.mjs`); keyboard-only logging (`keyboard.mjs`).

## Not testable yet (not built)

F11 goals, F15 unlink, F18 Splitwise import. (F12 repeating costs: `e2e/specs/f12-recurring.spec.ts`, 10 cases. F17 offline: `e2e/specs/offline-install.spec.ts`, 4 cases.)
Their cases get written when the screens exist.

## Manual checklist (needs your accounts or a real phone)

| case | what to check | needs |
| --- | --- | --- |
| M-1 | Sign-in code arrives in Gmail and Outlook inboxes, not spam, from your domain | Resend key + verified domain |
| M-2 | Razorpay test checkout: monthly plan with test UPI `success@razorpay`, then a failure with `failure@razorpay`; Premium turns on for both partners, then cancel keeps it until period end | Razorpay test keys + two plans |
| M-3 | Install to Home Screen on an iPhone (Safari) and an Android phone (Chrome); log an expense from each | two phones |
| M-4 | Live sync between two phones on mobile data, one on slow 3G | two phones |
| M-5 | VoiceOver (iPhone) and TalkBack (Android): log an expense and settle up without looking | phones |
| M-6 | Smallest phone width (360 px) and large text setting: nothing cut off on Add, Home, Insights | phone or DevTools |
| M-7 | Google sign-in | Google Cloud OAuth client (not built yet) |
| M-8 | Push notification when the partner adds an expense | installed app (push not wired to phones yet) |

## To check (not reproduced, so not bugs)

- "Today" and "Yesterday" follow the phone's time zone. A partner travelling abroad
  would date an expense by local time, not India time. Probably right, worth deciding.
- Search by category runs two queries and merges them; with a very long history
  (thousands of expenses in one category) the merged list may be slow. Not measured.
- Live updates were tested on one machine. Delivery on flaky mobile networks is M-4.
