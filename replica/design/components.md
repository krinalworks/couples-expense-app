# Components

The design system for the couples expense app. Tokens live in `tokens.json`
(light) and `tokens.dark.json` (dark); `build_css.py` turns them into
`tokens.css` and the Tailwind theme in `tailwind.css`. Every component below
uses roles (`bg-surface`, `text-muted`, `border-border`), never raw hex.
The working versions are on the app's `/design` page.

## What was rebuilt, and what was not

Rebuilt from the references, because users expect these patterns:

- a grouped grey page with white cards
- big display totals
- pill segmented controls
- a floating tab bar with a raised add button
- full-width primary buttons at the bottom of sheets
- radio cards for choices
- tinted category tiles
- money direction shown with words and a colour

Not taken: any logo, icon, illustration, avatar art, font file, copy or brand
colour.

- **Icons:** Lucide (ISC licence).
- **Font:** Inter (SIL Open Font License), self-hosted.
- **Accent:** a placeholder indigo until `/replica-brand` picks the real one.
  It is neither reference's brand colour.
- **Copy:** every label below is new.

## Foundations

| token group | values | notes |
| --- | --- | --- |
| colour roles | bg, surface, surface-2, border, border-input, text, text-muted, accent (+ hover, text, soft, on-), inverse, danger, success, warning (each with -text, -soft, on-soft), money-in, money-out, status-*, chart-* | 5 neutrals per mode, measured from the references (page, card, sunken, hairline, input border). Dark mode is its own set of steps, not an inversion |
| partner colours | blue, coral, teal, amber, pink, green, violet, red; each `solid` (rings, chart marks) and `tint` (avatar fill) | defaults: slot 1 teal, slot 2 coral. 12 of the 28 pairs clash for colour-blind or all readers (`partner_pairs` in tokens.json); the picker greys those out |
| category colours | 22 names, matching `category_templates.colour` in the schema; each `tint` (tile) and `ink` (icon) | icon on tile ≥ 3:1 in both modes |
| chart series | 8 slots in a fixed order (`chart-1`…`chart-8`), checked by the data-visualisation validator: colour-blind ΔE ≥ 11.8 between neighbours, light and dark | used for partners and for multi-series charts only. One-series charts use `chart-1` |
| type | xs 12/16 500, sm 14/20, base 16/24, lg 18/24 600, xl 22/28 700, 2xl 28/34 700, display 40/44 700 | Inter. Amounts in lists use tabular figures; hero amounts use proportional figures |
| space | 4 px base: 0, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64 | page gutter 16, card padding 16, gap between cards 12 |
| radius | sm 8, md 12, lg 16, xl 24, pill | chips and segmented controls are pills; cards lg; sheets xl at the top |
| shadow | card, pop, float | cards sit on a grey page, so their shadow is faint; the tab bar floats |
| motion | fast 120 ms, base 200 ms, slow 320 ms; standard ease and a sheet ease | `prefers-reduced-motion` turns movement off (fades only) |
| layout | content max 480; wide max 1040; header 56; tab bar 64 + safe area; add button 56; touch targets ≥ 44 | from 1024 px: a 248 px sidebar replaces the tab bar |

Contrast, checked by `contrast.py`: 62 text and UI pairs per mode, 0 below AA.
Run both after any change:

```bash
python3 contrast.py tokens.json && python3 contrast.py tokens.dark.json
```

Rules that apply to everything:

- **Money is never colour alone.** "You owe" / "Owes you", a sign and a
  colour together.
- **Text wears text roles,** never a partner or chart colour. A coloured dot or
  ring beside the name carries identity.
- **Status colours** (good, warning, serious, critical) are for budgets and
  sync only, and always come with an icon and a word.
- **Every interactive part** is a real `<button>`, `<a>` or input, has a 2 px
  `accent` focus ring with a 2 px offset (`focus-visible` only), and a target of
  at least 44 × 44 px.
- **INR formatting** is `Intl.NumberFormat('en-IN')`: ₹1,23,456.50. Whole
  rupees hide the paise (₹640, not ₹640.00) except in the keypad and on
  settle amounts.

---

## Navigation

```
Tab bar
  variants  5 items: Home, Expenses, [+ Add], Insights, Plan
  sizes     64px tall + safe-area inset; items 44px min; Add is a 56px circle raised 12px
  states    default, active (filled icon + label in fg, a pill behind the icon), badge (count, max "9+"), hidden while a sheet or the keyboard is open
  tokens    bg surface at 92% with backdrop blur, shadow float, radius pill (floating, 12px from the edges); Add: bg accent, icon on-accent
  a11y      <nav aria-label="Main">; links with aria-current="page"; Add is a button "Add expense"; the badge is in the label ("Expenses, 3 new")
  used on   every main screen (S08, S13, S17, S20 …); replaced by a sidebar from 1024px
```

```
Segmented control
  variants  2 or 3 options: Us / Me / All; Month / Year; List / Calendar
  sizes     sm 32px (inside cards), md 40px (screen top)
  states    default, selected (bg inverse, text on-inverse), focus-visible, disabled (whole control), one option hidden (Me when personal space is off)
  tokens    track surface-2, radius pill, font sm/600, motion base for the moving pill
  a11y      role="radiogroup" with role="radio" items; arrow keys move and select; the label names the control ("Show")
  used on   S08, S13, S17, S18, S24
```

```
Month picker
  variants  inline (‹ December 2026 ›), sheet (12 months of a year, year arrows)
  states    current month (the › arrow is disabled), past, month with no data (dimmed in the sheet)
  tokens    label lg/600; arrows are 44px icon buttons
  a11y      arrows are "Previous month" / "Next month"; the label is a button that opens the sheet; the sheet is a grid of buttons with aria-pressed
  used on   S13, S17, S20
```

```
Header
  variants  large title (2xl, scrolls away), compact (lg, centred, 56px, appears on scroll), with actions (avatar, bell, …)
  states    default, scrolled (hairline border-bottom), offline (shows the sync badge)
  a11y      the screen title is the page's <h1>
  used on   all screens
```

## Actions

```
Button
  variants  primary (accent), secondary (surface-2), ghost (no fill), danger (danger), inverse
  sizes     sm 32px, md 44px, lg 52px (full-width at the bottom of sheets)
  states    default, hover (accent-hover; others darken by surface-2 → border), active (scale .98), focus-visible (2px ring accent, offset 2), disabled (opacity .45, no pointer), loading (spinner replaces the icon, label kept, aria-busy)
  tokens    radius pill; font base/600 (lg), sm/600 (sm, md)
  a11y      real <button>; loading keeps the label for screen readers; icon-only buttons need aria-label
  used on   S01–S07, S09, S16, S21, S33, S35 …
```

```
Icon button
  variants  plain, tinted (surface-2 circle)
  sizes     36px visible inside a 44px hit area
  states    default, hover, pressed, focus-visible, disabled
  a11y      aria-label always
  used on   headers, month picker, sheets (close)
```

```
Floating add (in the tab bar)
  see Tab bar. Long press (500 ms) opens the quick-add chips menu.
```

## Money and numbers

```
Money text
  variants  display (40/44 700, hero totals), lg (22/28 700), row (base/600, tabular), signed (+ / −)
  states    positive, negative, zero ("₹0", muted), hidden (••••, when the app is locked or amounts are hidden), loading (skeleton the width of "₹00,000")
  tokens    text by default; money-in for "owes you", money-out for "you owe", always with the words
  a11y      read as "₹1,23,456"; the sign is spoken ("minus"); hidden amounts read "amount hidden"
  used on   everywhere
```

```
Amount keypad
  variants  default (digits, ., backspace), with currency chip (premium: change currency)
  sizes     keys 56px tall, 3 columns, 8px gaps; the amount above it uses the display style
  states    empty (shows ₹0 in muted and a blinking caret), typing, max length (10 digits before the point, 2 after; the key shakes and does nothing), disabled (while saving)
  tokens    keys surface-2, pressed border; amount display
  a11y      the amount is an <input inputmode="decimal"> so a hardware keyboard and screen readers work; the on-screen keys are buttons with labels ("Delete"); aria-live polite on the amount
  used on   S09, S16, S21, S23
```

```
Contribution bar
  variants  two partners (two segments with a 2px gap), one partner only (one full segment), tracking-only (same, no balance line)
  sizes     12px bar, radius pill
  states    equal, uneven, one partner only, empty (track only, "No shared spending yet")
  tokens    segments use each partner's solid colour; names and amounts in fg below each end; % in muted
  a11y      not a chart for screen readers: a sentence ("Priya paid ₹18,240 (62%), Aarav paid ₹11,180 (38%)"); colour is never the only label
  used on   S08, S17, S18
```

```
Balance card
  variants  you owe, owes you, settled up, multi-currency (rupee total with a note)
  states    default, loading (skeleton), tracking-only (not shown)
  tokens    card surface, radius lg; the amount is lg in money-in or money-out; the words "You owe Aarav" / "Aarav owes you" / "All settled" in fg
  a11y      one sentence for screen readers; "Settle up" is a real button
  used on   S08, S15
```

```
Budget meter
  variants  bar (category rows), large bar with label (overall, on Home and S20)
  states    under 80% (chart-1 fill), 80–99% (status-warning + alert icon + "Close to the limit"), 100% and over (status-critical + icon + "Over by ₹2,300"); the fill stops at 100%, the text says the rest
  tokens    track surface-2, height 8px (row) or 12px (large), radius pill
  a11y      role="meter" with aria-valuenow, min and max, and an aria-valuetext sentence
  used on   S08, S19, S20
```

The recon listed a ring for the overall budget. A bar takes less room and is
easier to read, so all budgets use bars.

## Charts

Hand-built SVG, three forms, all following the data-visualisation rules: thin
marks, 4 px rounded data ends on the baseline, 2 px gaps, recessive axes, a tap
or hover layer, and a table view. No chart library (the architecture said
Recharts; three small forms do not need it).

```
Daily spending line (this month against usual)
  variants  Us, Me
  states    loading (skeleton), empty (flat line at 0 with "Nothing yet this month"), partial month (line stops at today, a dot marks today), full month
  marks     2px line in chart-1 for this month (cumulative); "usual" is a chart-usual band, labelled at its right end, not a series
  interaction  drag or hover shows a crosshair and a tooltip ("12 Dec · ₹18,240 so far · usual ₹16,900")
  a11y      a summary sentence above ("₹2,400 under usual so far"); "Show as table" link
  used on   S08, S17
```

```
Monthly bars
  variants  12 months (S18), 6 months (S19)
  states    loading, months with no data (no bar, the tick stays), selected month (darker step + value label)
  marks     one series: chart-1, bars with a 2px gap and 4px rounded tops; current month labelled
  interaction  tap a bar to select it and show its value; arrow keys move the selection
  a11y      each bar is a focusable element with an aria-label ("March, ₹42,180"); table view
  used on   S18, S19
```

```
Category ranking (replaces the donut)
  variants  top 6 + "Other" (S08, S17), full list (S17 "See all")
  states    loading, empty, one category
  marks     a ranked list: category tile, name, amount, %, and a thin bar in chart-1 scaled to the largest category. One hue: the tile carries identity, not the bar colour
  interaction  tap a row → S19 drill-down
  a11y      a list of links; the bar is decorative (the % is in the text)
  used on   S08, S17, S18
```

The recon listed a category donut. Donuts make close values hard to compare,
and with up to 30 categories they run out of colours. Ranked bars are read
faster, and each category keeps its own tile colour.

## Expenses

```
Category icon
  variants  tile (40px, radius md), small (28px), large (56px), icon-only chip
  states    default, archived (desaturated: surface-2 tile, muted icon)
  tokens    category-{colour}-tint background, category-{colour}-ink icon (Lucide, 20px, stroke 2)
  a11y      decorative (aria-hidden) when the name is next to it; otherwise aria-label = category name
  used on   S09–S19, S30
```

```
Category chip
  variants  suggested (in the add sheet's first row), regular, compact (icon only, 44px)
  states    default (surface-2), selected (accent-soft fill, on-accent-soft text, 2px accent ring), disabled (archived)
  a11y      a radiogroup in the add sheet (one category per expense); a checkbox group in filters
  used on   S09, S11, S14
```

```
Avatar
  variants  photo; initials on the partner's tint with a 2px ring in their solid colour; pair (two, overlapping by 8px, a 2px surface ring between them)
  sizes     24, 32, 40, 56, 88
  states    default, placeholder (partner not joined: dashed ring, initials muted, "Invited" on larger sizes), loading (skeleton circle), photo failed (falls back to initials)
  a11y      alt = the person's name; decorative when the name is next to it
  used on   S03, S04, S08, S09, S12, S15, S26
```

```
Payer toggle ("Paid by")
  variants  two avatars with names, one selected
  states    me (default), partner, disabled (partner placeholder can still be chosen)
  tokens    selected: surface with a 2px ring in that partner's solid colour and a check; unselected: surface-2
  a11y      radiogroup "Paid by"
  used on   S09, S12
```

```
"For" selector
  variants  Us (split by our rule), Me (just mine), Partner (I paid for them), Treat (my treat, nobody owes)
  states    selected (Us by default); Me is always offered, because a personal expense is still visible to the partner while the personal space is off. A separate "Private" switch appears under Me only when the couple has turned the personal space on
  tokens    as Category chip; each option has an icon and a one-line hint under the row ("Aarav owes you ₹320")
  a11y      radiogroup "Who is it for"; the hint is aria-live polite
  used on   S09, S12
```

```
Expense row
  variants  default, personal (lock icon if private), recurring (repeat icon), with photo (paperclip), deleted (strike, "Restore" button), settlement (arrow icon, "Priya paid Aarav")
  sizes     64px min height; tile 40px; title base/600, meta sm muted ("Aarav paid · Groceries"), amount row style right-aligned
  states    default, pressed (surface-2), swiping (Edit / Delete actions revealed on touch; on desktop they show on hover and in a menu), syncing (sync badge "waiting"), sync failed (badge + "Retry")
  a11y      the row is one link to S12 with a full label ("Groceries, ₹640, paid by Aarav, today"); swipe actions are also in the detail screen, so swiping is never the only way
  used on   S08, S13, S19, S26
```

```
Day header
  variants  Today, Yesterday, weekday + date ("Mon 8 Dec")
  states    today, past
  tokens    sm/600 muted label, day total right-aligned in tabular muted; sticky under the screen header
  a11y      <h2> per day
  used on   S13
```

```
Search bar
  variants  default, with filter button and active-filter count
  states    empty (placeholder "Search by name, note or amount"), typing (clear button), results, no results (empty state with "Clear filters")
  tokens    surface-2 fill, radius pill, 44px
  a11y      <input type="search"> with a label; results count announced politely
  used on   S11, S13
```

```
Filter chip
  variants  default, active (accent-soft), removable (× inside, 44px hit area)
  a11y      toggle buttons with aria-pressed; remove buttons labelled "Remove filter: Groceries"
  used on   S13, S14
```

```
Date chip / date picker
  variants  Today, Yesterday, a date ("3 Dec"); opens the native date input in a sheet
  states    default (Today), custom date, future date warning ("That's in the future")
  a11y      chips are radio buttons; the picker is the platform's <input type="date">
  used on   S09, S14, S16
```

```
Sync badge
  variants  in a row (dot + word), in the header (cloud icon + count)
  states    synced (hidden), waiting ("Waiting to sync", muted clock), failed ("Not synced · Retry", danger-text + alert icon)
  a11y      status text, never icon alone; failures announced once
  used on   S08, S12, S13
```

## Containers and feedback

```
Card
  variants  default (surface, radius lg, shadow card, padding 16), grouped list (rows divided by hairlines inset 56px), highlighted (accent-soft)
  used on   every screen
```

```
Bottom sheet
  variants  short (content height), tall (90%), full (keypad screens on small phones)
  states    opening, open, dragging (follows the finger), closing, with keyboard (rises above it)
  tokens    surface, radius xl at the top, drag handle 36 × 4 in border, scrim rgba(10,10,15,.40), motion slow + sheet ease
  a11y      a modal dialog (Radix Dialog): focus moves in and is trapped, Escape and a Close button close it, focus returns to the opener; on desktop it is a centred dialog (max 480)
  used on   S09, S10, S14, S16, S21
```

```
Confirm dialog
  variants  standard, destructive (danger button), type-to-confirm (the button enables only after typing the couple's name)
  a11y      role="alertdialog"; the safe choice has initial focus
  used on   S12, S34, S35
```

```
Toast
  variants  success, with Undo (5 s, pauses on hover and focus), error (stays until closed)
  tokens    inverse background, on-inverse text, radius md, shadow pop; sits above the tab bar
  a11y      role="status" (success) or role="alert" (error); Undo is reachable by keyboard (F6 / focus moves are not stolen)
  used on   S09, S12, S13
```

```
Banner
  variants  info (invite pending: "Aarav hasn't joined yet · Share invite"), warning (offline, billing issue), update available, install the app (iPhone: "Add to Home Screen for alerts")
  states    shown, dismissed (remembered per device)
  tokens    accent-soft / warning-soft, radius lg, icon + text + one action
  a11y      role="status"; dismiss button labelled
  used on   S08, S33
```

```
Empty state
  variants  per screen, each with one action ("Log your first expense", "Set a budget")
  tokens    a 64px Lucide icon in an accent-soft circle (no illustrations until the brand step), title lg, one sentence muted, a primary button
  used on   S08, S13, S17, S20, S22, S24, S26
```

```
Skeleton
  variants  row, card, chart, text line, circle
  tokens    surface-2 with a slow shimmer (none under reduced motion)
  a11y      the container has aria-busy="true"; skeletons are aria-hidden
  used on   S08, S13, S17
```

## Forms and setup

```
Text field
  variants  default, with prefix (₹), with helper text, multiline (note)
  sizes     48px
  states    default, focus (accent border + ring), filled, error (danger border + message below with an icon), disabled
  tokens    surface, border border-input, radius md; label sm/600 above
  a11y      <label for>; errors linked with aria-describedby and aria-invalid
  used on   S03, S04, S21, S25, S28
```

```
OTP input
  variants  6 boxes
  states    empty, filling, filled, error (shake + "That code didn't work"), expired ("Send a new code")
  a11y      one <input autocomplete="one-time-code" inputmode="numeric" maxlength="6"> drawn as 6 boxes, so paste and SMS autofill work; the label says "6-digit code sent to …"
  used on   S02
```

```
Radio card
  variants  with a value on the right ("Settle all · ₹2,150"), with a description
  states    default, selected (accent ring 2px), disabled
  a11y      native radio inside a label
  used on   S05, S16, S33
```

```
Switch
  variants  default
  states    off, on (accent), disabled, busy
  a11y      role="switch" (Radix Switch) with a visible label
  used on   S25, S29, S31, S32
```

```
Colour swatch picker
  variants  8 partner colours
  states    selected (check + ring), clashes with partner's colour (disabled, crossed, "Too close to Aarav's colour")
  a11y      radiogroup; colour names in labels ("Teal")
  used on   S03, S04, S28
```

```
Share card (invite)
  variants  link (WhatsApp first, then Share, Copy), code ("K7MX2Q", spaced in groups of 3), QR (desktop)
  states    default, copied ("Copied" for 2 s), expired ("This invite expired · Make a new one")
  a11y      the code is read character by character (aria-label with spaces)
  used on   S06
```

## Settings and money

```
List row (settings)
  variants  navigation (chevron), toggle (switch), value (muted value + chevron), destructive (danger-text)
  sizes     52px min
  states    default, pressed, disabled
  a11y      the whole row is the link or the switch's label
  used on   S27–S35
```

```
Paywall card
  variants  plan option (monthly, yearly with "2 months free"), feature list with checks, trial note ("14 days free, then …"), "covers both of you"
  states    selected, processing (button loading), error (inline message + retry), already premium (manage instead of buy)
  a11y      plan options are radio cards; the price is in the label
  used on   S33
```

```
Activity row
  variants  added, edited (shows "₹640 → ₹720"), deleted (with Restore), settled, rule changed, budget alert (status icon), partner joined, weekly summary
  states    unread (a 8px accent dot + fg title), read (muted)
  a11y      unread state is in the label ("New: Aarav added Groceries ₹640")
  used on   S26
```

```
Goal card
  variants  card (S22), compact on Home (could)
  states    active, reached ("Reached!" + check), overdue (warning-text "Target date passed"), archived
  marks     progress bar like the budget meter, with each partner's share as two segments of their colours (same rules as the Contribution bar)
  a11y      a meter with a sentence ("₹32,000 of ₹60,000 saved, 53%")
  used on   S08, S22, S23
```

## Behaviour notes for the build

- **Bottom sheets on phones, dialogs on desktop:** the same component, chosen
  by a 768 px media query.
- **Optimistic saves:** a new expense appears at once with the sync badge in
  "waiting". A failure turns the badge red and keeps the expense on the phone.
- **The add sheet opens with the keypad focused.** Category, payer and "For"
  fit on one screen on a 360 × 640 phone, without scrolling.
- **Haptics** (`navigator.vibrate(10)`) on save and on keypad keys, where
  supported, and off under reduced motion.
