# Build log

One line per screen: ID, date, status, what is missing, what was harder than
expected. Data comes from the demo data layer (`lib/data/demo.ts`):
localStorage, live between tabs. `/replica-backend` swaps in Supabase behind
the same functions.

Checks run on every built screen (`e2e/screens.mjs`): 390 and 1440 wide, no
console errors, no axe WCAG A/AA violations, no sideways scrolling.
`e2e/core-loop.mjs` runs the vertical slice with two tabs as two phones.
`e2e/keyboard.mjs` logs an expense with the keyboard only.

| ID | date | status | missing | harder than expected |
| --- | --- | --- | --- | --- |
| shell | 2026-12-10 | done | service worker and install prompt (M0) | Next 16 keeps the previous screen mounted but hidden, so tests must look at visible elements only |
| S01 | 2026-12-10 | partial | Google sign-in, Add to Home Screen hint | — |
| S02 | 2026-12-10 | done | real email sending (backend) | the screen bounced back to S01 once the code was used; fixed |
| S03 | 2026-12-15 | done | — | the photo is picked before the couple exists, so it waits in the setup draft and uploads right after; a failed upload never blocks setup |
| S04 | 2026-12-10 | partial | photo upload | — |
| S05 | 2026-12-10 | done | — | — |
| S06 | 2026-12-10 | partial | QR code, separate revoke | — |
| S07 | 2026-12-10 | done | — | the signed-out path needs the invite remembered across sign-in |
| S08 | 2026-12-15 | partial | Us/Me switch, quick-add chips, upcoming bills | install card and offline bar added 12-15 |
| S09 | 2026-12-15 | partial | receipt photo, duplicate warning (offline queue and Repeat added 12-15) | grid columns stretched to fit the category chip row and pushed the page sideways; fixed on every screen |
| S10 | 2026-12-10 | done | — | — |
| S11 | 2026-12-10 | partial | groups, recent row, create category | — |
| S12 | 2026-12-10 | partial | edit history, comments, receipt | — |
| S13 | 2026-12-10 | done | swipe actions | — |
| S14 | 2026-12-10 | partial | custom date range, amount range, sort (filters live in a sheet on S13; /expenses/search is a placeholder) | — |
| S15 | 2026-12-10 | done | per-period breakdown | — |
| S16 | 2026-12-10 | partial | pay through a UPI link, settle through a date, choose the date | — |
| S17 | 2026-12-10 | done | top expenses list | — |
| S18 | 2026-12-10 | partial | contribution by month, premium gate | — |
| S19 | 2026-12-10 | done | budget line (needs category budgets) | — |
| S20 | 2026-12-10 | partial | category limits, alert badges (premium) | — |
| S21 | 2026-12-10 | partial | category, alert thresholds, copy last month | — |
| S22–S23 | — | not started | goals (placeholder screens) | — |
| S24 | 2026-12-15 | partial | calendar view; "mark as paid" for ask-first costs (the nudge says to add it by hand) | a long name pushed rows past the screen edge; the list needed its own one-column grid |
| S25 | 2026-12-15 | done | custom split for one cost (uses the usual split) | the tab bar covered Save on screens below Plan; now hidden there, as below Expenses |
| S26 | 2026-12-10 | done | Restore from a delete row | — |
| S27 | 2026-12-10 | done | — | — |
| S28 | 2026-12-15 | partial | UPI ID | photos are private, so screens use short-lived links, reused until near expiry so the picture doesn't flicker on every refresh |
| S29 | 2026-12-10 | partial | settle period, currency, unlink link | — |
| S30 | — | not started | categories (placeholder screen) | — |
| S31 | 2026-12-15 | done | real phones not tried yet (needs a deployed HTTPS site); recap timing is fixed at Monday 9 am India time | a switch flipped back on screen after saving (fixed before commit); web-push only sends over HTTPS, so tests run a stand-in push service with a throwaway certificate |
| S32 | — | not started | security (placeholder screen) | — |
| S33 | 2026-12-10 | yes | plan, trial, renewal, upgrade through Razorpay, one-tap cancel (built in /replica-backend) | — |
| S34 | 2026-12-10 | partial | Splitwise import (full JSON copy and account deletion added in /replica-backend) | — |
| S35 | — | not started | unlink (placeholder screen) | — |
| S36–S38 | — | later | store apps and phase 2, per the plan | — |

## Bigger than it looked

- **Real-time across phones**: done in `/replica-backend` with Supabase
  Realtime; two separate browsers see each other's changes in about 0.2 s.
- **Offline logging** (feature 34, a must-have) is not started. It needs a
  queue on the phone, a service worker, and replays that are safe to repeat
  (the `client_id` is already in place for that).
- **Data isolation** is enforced and tested in `schema.sql`, and tested
  again on real Supabase through the API (`e2e/isolation.mjs`). The demo
  layer keeps everything in one browser. See `replica/backend.md`.

## /replica-test (2026-12-10)

65 Playwright cases on the real local backend, all passing, plus the earlier scripts.
Four bugs found and fixed test-first (1 S2, 2 S3, 1 S4); none open. Details in
`replica/test-plan.md` and `replica/bugs.md`. Manual checks M-1 to M-8 need real
accounts or phones.

## Build: filling the gaps (2026-12-15)

| item | date | status | missing | harder than expected |
| --- | --- | --- | --- | --- |
| Installable app (2j) | 2026-12-15 | done | real icons and name (/replica-brand) | Chromium's test offline switch blocks page loads before the service worker answers, so the offline tests run their own app server and stop it |
| Repeating costs (2f) | 2026-12-15 | done | calendar, mark as paid, a custom split per cost, reminders as push (comes with push) | the database job already existed; turning on Repeat for today's expense would have added it twice, so the save can now skip the first date (new migration) |
| Offline logging (2a) | 2026-12-15 | done | edit, delete and settle offline (they say they need a connection); expense detail and edit screens open offline only if opened online before | **Bigger than it looked**: screens also need their last data offline, so every read is now kept on the phone; and the database client retries for a long time, so the app trusts the phone's offline signal and uses the copy at once |

### Phone notifications (2g)

The server side was already done in `/replica-backend`. This adds the phone side:
the turn-on switch, the browser subscription, a one-time card on Home (shown only
after the install card is gone, so Home never stacks two), and S31. On iPhone the
screen explains the Home Screen step instead of showing a switch that can't work.
Tests replace the browser's push service with a small HTTPS server, so the real
encryption and sending code runs end to end. Still to try by hand: a real Android
phone and an installed iPhone, once the app is deployed.

### Profile photos (2b)

Picked in setup (S03) or Profile (S28), squared and shrunk to 512 px on the phone
(about 30-60 KB), stored in the couple's private folder with a new file name each
time; the old file is deleted. Another couple can't read, link or write them
(S28-N2). Not done: the invited partner can't add a photo while joining (they add
it in Profile afterwards), and there's no cropping tool, only a centre square.

