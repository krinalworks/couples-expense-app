# Bugs

Found by `/replica-test` on 2026-12-10 and 2026-12-16, against local Supabase. Every bug below was
reproduced by a failing test first, then fixed, and the test stays in the suite.

| | open | fixed |
| --- | --- | --- |
| S1 | 0 | 0 |
| S2 | 0 | 1 |
| S3 | 0 | 3 |
| S4 | 0 | 3 |

### BUG-005: The database accepts a payment dated in the future

- Severity: S3
- Flow / case: F08 / S16-N1
- Screen: S16 Settle up (the server behind it)
- Build: 7c5dd34  Browser / device: n/a (database call), Playwright 1.63

Steps
1. Priya pays ₹800, so Aarav owes ₹400.
2. Record Aarav's ₹400 payment through the app's database call with tomorrow's date.

Expected: refused, as the settle-up screen does (its date picker stops at today).
Actual: stored. The balance then disagrees between screens until that date arrives.
Evidence: S16-N1 failed: `error` was null and one settlement row existed.
Suspected cause: only the screen checked the date; `record_settlement` didn't.
Status: fixed in e11da1a (a database guard refuses dates after the couple's today)

### BUG-006: Enter doesn't confirm in a "type to confirm" box

- Severity: S4
- Flow / case: F15 / S35-E2 (also delete account, F16)
- Screen: S35 Unlink, and Delete account on S34 Data
- Build: 7c5dd34  Browser / device: Chromium (Playwright 1.63), Pixel-size 412 px

Steps
1. Settings → Unlink → Unlink from Aarav.
2. Type "unlink" in the box and press Enter.

Expected: confirmed, like submitting a form.
Actual: nothing happens. Workaround: Tab to the Unlink button and press Enter.
Evidence: S35-E2 timed out waiting for /setup/profile after Enter.
Status: fixed in e11da1a (Enter confirms once the word matches; the phone keyboard shows "Done")

### BUG-007: Exported files are named with the server's date

- Severity: S4
- Flow / case: export / EXP-E1
- Screen: S34 Your data
- Build: 7c5dd34

Steps
1. Between midnight and 5:30 am India time, download a CSV.

Expected: `expenses-<today in India>.csv`.
Actual: named with yesterday's date (the server runs on UTC).
Evidence: EXP-E1, run at 02:08 IST on 17 Dec, expected `expenses-2026-12-17.csv`.
Status: fixed in e11da1a (named by the couple's time zone)

### BUG-002: Searching by a category name never returns and floods the backend

- Severity: S2
- Flow / case: F07 / F07-H1
- Screen: S13 Expenses (search)
- Build: 44384a2  Browser / device: Chromium (Playwright 1.63), Pixel-size 412 px

Steps
1. Have an expense in Subscriptions called "Netflix".
2. Open Expenses and type "subscriptions" in the search box.

Expected: Netflix is listed.
Actual: The list never loads. The app keeps sending requests to the database for as long as the screen is open.
Evidence: F07-H1 failed: `getByText('Netflix')` not found after 6 s.
Suspected cause: `listExpenses` in `lib/data/supabase.ts` matched the category, then called itself with the same search text, which matched the category again, forever.
Status: fixed in c5ca873 (the inner calls skip category matching)

### BUG-001: "By income" with one income left empty gives that partner 100%

- Severity: S3
- Flow / case: F01 / F01-E3, and F13 in Settings
- Screen: S05 setup split, S29 couple settings
- Build: 44384a2  Browser / device: Chromium, 412 px

Steps
1. During setup, pick "By income".
2. Fill in your income (₹80,000) and leave your partner's empty.
3. Tap Next.

Expected: Next stays disabled until both are filled (0 is allowed).
Actual: Next works, and the split is saved as 100% / 0% without saying so.
Evidence: F01-E3 failed: Next was enabled with one income empty.
Suspected cause: an empty field counted as 0.
Status: fixed in c5ca873 (both fields required; hint says to enter 0 if one of you has no income; a saved 0 now shows as "0" in Settings)

### BUG-003: Back and Delete leave the app when an expense was opened from a link

- Severity: S3
- Flow / case: F06 / F06-H2, F06-E3
- Screen: S12 expense detail, S11 edit, every screen with a Back arrow
- Build: 44384a2  Browser / device: Chromium, 412 px

Steps
1. Open an expense straight from a link (as a notification or a shared link would).
2. Tap Delete expense.

Expected: You land on the expense list with an Undo toast.
Actual: The browser goes back to whatever was before the app (a blank page in the test). The Undo toast is lost with it. The Back arrow did the same.
Evidence: F06-H2 failed: the Undo button never appeared.
Suspected cause: `router.back()` with no app screen to go back to.
Status: fixed in c5ca873 (`lib/nav.ts` counts screens; with nothing to go back to, Back goes to Home or the list)

### BUG-004: The amount field loses its label while the split sheet is open

- Severity: S4
- Flow / case: F05 / F05-H1
- Screen: S10 add expense with the split sheet
- Build: 44384a2  Browser / device: Chromium, 412 px, axe-core

Steps
1. On Add, enter ₹1,000 and open "Change the split for this one".

Expected: No accessibility violations.
Actual: axe reports "critical label: #amount": the field's hidden label is hidden from screen readers too while the sheet is open.
Evidence: F05-H1 axe result.
Suspected cause: a visually hidden `<label>` that the sheet's focus trap marks as hidden.
Status: fixed in c5ca873 (the field carries its own `aria-label`)

## Test mistakes, not bugs

These failed on the first run because the test was wrong. Recorded so they aren't mistaken for app bugs later:
the browser ran in UTC instead of India time; categories outside the first eight are behind "All";
"Me" appears in two groups; a split-rule lookup picked another test's couple.
Retest, 2026-12-16: three cases failed between midnight UTC and midnight IST because the test
helpers worked out "today" on UTC while the app (correctly) uses the couple's India date. The test
runner now runs on India time. And S35-E2 first expected focus in the typing box; it starts on
Cancel, the safe choice, which is right.
