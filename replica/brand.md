# Brand: Humdo

Working name **Humdo**. It's from Hindi *hum do*, "we two". It fits a couples app, is easy to
say in English and Hindi, and doesn't sound like Splitwise, Couplesplit, Honeydue or Tandem.
It drives angle A from `fixes.md`, "Free that stays free", with C, "understand it together", as
the voice.

**Things to know about the name:**
- *Hum Do Hamare Do* ("we two, our two") was a well-known Indian family-planning slogan and a
  2021 film title. That makes the phrase familiar and warm, but a trademark lawyer should look at
  film and media classes as well as software and finance.
- **Treat this name as provisional until a lawyer clears it.** These are screening checks only,
  not legal clearance. To rename, change `lib/brand.ts`, `public/sw.js` and
  `supabase/templates/sign-in-code.html`, plus the email subject in `supabase/config.jsonc`.

## 1. Candidates

I generated 20 names across five styles and cut them with these filters:
- not similar to the originals or other apps in the category
- easy to spell after hearing it once
- fits the angle

| style | candidates | fate |
| --- | --- | --- |
| descriptive | Ourspend, Bothpaid, Fairshare, Moneymate, Ourbook | Fairshare, Moneymate and Ourspend are already App Store names; Bothpaid and Ourbook are flat |
| compound | Twopot, Ourpot, Paisapair, Kittyup, Nestfund | Kittyup is too close to Kittysplit and Kitty Share. Ourpot clashes with "Our Pot", a household expense tracker on Product Hunt |
| invented | Hisaabi, Oursies, Andus | Hisaabi is already an App Store name; Oursies.com is a live site called Oursies; Andus.com is "Andus Family" |
| metaphor | Saath, Jodi, Duet, Togetherly | all crowded on the App Store (Saath x4, Jodi matrimony apps, Togetherly couples apps, Duet) |
| verb / phrase | Humdo, Dono, Tandem | Dono is a Hinglish keyboard. Tandem is one of the couples apps studied, so it's out |

**Final five:**
1. Humdo (recommended)
2. Paisapair
3. Twopot
4. Nestfund
5. Ourpot, kept as the reserve because of the "Our Pot" clash.

## 2. Checks

"Run" means I ran it on 2026-12-16 from this machine. "To run" means nobody has run it yet. No
row says "available" unless a check returned that.

| check | Humdo | Paisapair | Twopot | Nestfund | Ourpot |
| --- | --- | --- | --- | --- | --- |
| App Store, India: exact search | run: no results | run: no results | run: 1 unrelated result (SA Tax) | run: 0 India results with this name | run: no results |
| .com domain (RDAP) | run: **registered**, page says "for sale" | run: **not registered** | run: registered | run: registered | run: registered |
| .in domain (RDAP) | run: not registered | run: not registered | run: not registered | run: not registered | run: not registered |
| .app domain (RDAP) | run: **registered 2026-11-23**, blank page | run: not registered | run: not registered | run: registered | run: registered |
| the web ("name" + app) | run: no app found | run: no exact match; close: **PairPay** (two-person money tracker, Product Hunt 2025) and Paisa (credit tracker) | run: no app found | to run | run: **"Our Pot" expense tracker exists** |
| India trademark, classes 9, 36, 42 | to run, at ipindiaonline.gov.in, Public Search | to run | to run | to run | to run |
| US trademark (USPTO tmsearch) | to run | to run | to run | to run | to run |
| EU (EUIPO / TMview) | to run | to run | to run | to run | to run |
| Canada | to run | to run | to run | to run | to run |
| WIPO Global Brand Database | to run | to run | to run | to run | to run |
| Google Play: exact search | to run (no official search API) | to run | to run | to run | to run |
| handles: Instagram, X, GitHub | to run (GitHub's API is limited in this session) | to run | to run | to run | to run |

**What this means:**
- **Humdo:** the obvious domains are taken or parked, so plan on **humdo.in**, or a .com variant
  such as gethumdo.com or humdoapp.com.
- **humdo.app:** registered three weeks ago by someone unknown. Watch whether a product appears
  there.
- **Paisapair:** the one name with every domain free. It's the fallback if a lawyer finds a
  problem with Humdo.

The India trademark check matters most, because India is the launch market. It's a web form with a
captcha, so it needs a person.

## 3. Palette

The originals' colours, taken from their store screenshots, are recorded in `brand.json`:
- **Splitwise:** teal-green and orange.
- **Couplesplit:** blue.

Humdo's brand colour is **jamun**, a deep plum named after the Indian fruit. It's a different
colour family from all three.

| role | light | dark |
| --- | --- | --- |
| accent (buttons, + button, focus ring) | `#8e2c6f` | `#a8388a` |
| accent-hover | `#76225c` | `#92307a` |
| accent-text (links, wordmark) | `#7d2662` | `#f2a9da` |
| accent-soft / on-accent-soft | `#f8eaf3` / `#661d50` | `#3a1c33` / `#f7cbe8` |
| on-accent | `#ffffff` | `#ffffff` |

**Default partner colours: amber and violet.** They used to be teal and coral, which together look
too much like Splitwise's teal-and-orange pair. The new pair passes the app's own
colour-blindness check. Teal and coral are still in the list of colours a person can choose
themselves.

**Contrast:** `contrast.py` reports 62 pairs, 0 failing, in both light and dark. The tightest is
the dark accent as a UI colour on surface, at 3.06:1. It meets the 3:1 floor, but the margin is
thin.

## 4. Logo brief

- **The idea:** two equals, side by side, one shared thing. Hum do, "we two".
- **Mark:** a symbol plus a wordmark. For the symbol, explore two rounded shapes that lean
  together or share an edge. The pair of dots on the welcome screen is a stand-in. Wordmark in
  lowercase or title case, Inter bold or a custom cut. Don't use a heart; every couples app does.
- **Must work at:** 16px (favicon, symbol only) and as a 1024px app icon.
- **Deliverables:**
  - an SVG of the symbol, the wordmark and the lockup
  - a 1024×1024 app icon with **no transparency**, for iOS
  - a maskable 512 icon with the mark inside the middle 80%
  - a favicon set: 16, 32, 180 and 192 px
  - a 1200×630 social image
- **Must not resemble the originals' marks:**
  - none of Splitwise's teal and orange, nor its angular "S" letterform
  - no Couplesplit blue
  - no Honeydue honey or bee imagery
  
  Put the drafts next to their App Store icons before choosing.
- **Current icons:** two linked rings in jamun, drawn by `scripts/icons.py`. They're a
  placeholder until the real mark exists.

## 5. Voice

**Three words:**
- **Warm, not cute.** Talk like a friend who's good with money. No pet names, puns or emoji in the
  interface.
- **Plain, not cold.** Short sentences and everyday words. Say "you owe", not "outstanding
  liability".
- **Fair, not preachy.** We show who paid what. We never judge a purchase or take a side.

**Do and don't:**

| do | don't |
| --- | --- |
| "Priya paid ₹640 for groceries" | "Priya spent too much on groceries" |
| "You're square" | "Balance: ₹0.00 (settled)" |
| "That didn't go through. Try again." | "Something went wrong" / "Error 500" |
| "Logging stays free, always." | "Upgrade to unlock unlimited expenses!" |
| "Unlinking closes your shared space. You each keep a copy for 30 days." | "Are you sure? This is permanent!!" |

**The ten most-seen strings, rewritten:**

| where | before | after |
| --- | --- | --- |
| Welcome, headline | Your money, together. | Two of you, one clear picture. |
| Welcome, pitch | …Both of you see it straight away, and always know where you stand. | Log what you spend in seconds. You both see it straight away, and logging stays free, always. |
| Welcome, hint | New or returning, it's the same step… | First time or back again, it's the same step: we'll email you a 6-digit code. |
| Home, empty state | Nothing logged yet | Your first expense goes here |
| Expenses, empty state | No expenses yet / Everything either of you adds shows up here, day by day. | Nothing logged yet / Whatever either of you adds lands here, newest first. |
| Any failed action | Something went wrong. Try again. | That didn't go through. Try again. |
| Failed request | Something went wrong. Check your connection and try again. | That didn't go through. Check your connection and try again. |
| Invite message | …invited you to track your shared spending together. | …invited you to Humdo, so you can track what you spend together. |
| Sign-in email, subject | Your sign-in code | Your Humdo code |
| Sign-in email, body | Here's your sign-in code: / Type it into the app. | Your Humdo sign-in code: / Type it into Humdo. |

These strings were already in this voice and stay as they are:
- "You're square"
- "Saved ₹640 · Groceries"
- "Add expense"

The "coming next" note in Data settings used to name the original app. It now reads "Bring in
your history from another app (CSV)".

## 6. Sweep

```
python3 sweep.py . --config replica/brand.json
Clean. Nothing of the original's name, domain or colours found.
```

**Checked by eye** on 2026-12-16, at 390px:
- the welcome screen, light and dark, with the wordmark (`replica/brand/welcome-*.png`)
- the /design page (`replica/brand/design-*.png`)
- the regenerated icons
- the sign-in email in the local mailbox: subject "Your Humdo code"
- page titles: "Humdo", and "Goals · Humdo" on inner screens
- the install name in the manifest
- the downloaded file name: `humdo-YYYY-MM-DD.csv`

**Not checked:** there is no social (OG) image yet. It comes from the logo deliverables, then
`/replica-launch`.

**After the changes:** 108 automated tests pass (4 screenshot-only tests skipped). Typecheck and
lint are clean.
