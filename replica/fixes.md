# What users hate, what's missing, and how this app wins

Written by `/replica-entrepreneur` on 2026-12-16. Inputs: `replica/reviews.csv`, ranked in
`replica/feedback.md` with the themes in `replica/themes.json`.

## The sample, honestly

**851 reviews and comments**: 754 App Store reviews and 97 Hacker News comments.

| app | App Store | Hacker News | notes |
| --- | --- | --- | --- |
| Splitwise | 450 (150 each from India, US, UK) | 97 | Nov 2025 to Dec 2026 on the App Store |
| Honeydue (couples) | 150 (US) | | Apr 2024 to Dec 2026 |
| Tandem (couples) | 150 (US) | | Jun 2024 to Dec 2026 |
| Couplesplit | 2 (US) | | it's new; 2 is all the feed had |
| Fairmony | 2 (US) | | same |

How it was collected: Apple's official customer-reviews RSS feed (the most recent 150 per
storefront, which is all it serves) and the Hacker News Algolia API. Both are official
public feeds. Texts are copied exactly; each row links to the feed page that holds it,
plus the review's ID, because the App Store has no link to a single review.

**Not collected, and why:** Google Play (no official review feed; its pages load reviews
by script), Trustpilot and G2 (their terms forbid automated collection), and Reddit
(its API needs an account and app key, which only you can create). Two sources, not the
three the method asks for, so every theme below has two sources at most. Reading 30
Google Play reviews for Splitwise in India by hand would be the best next addition.

**Counts are keyword matches** on 1 to 4 star reviews plus Hacker News comments. Treat
them as a rough size, not a survey. Couplesplit and Fairmony are too new to say anything
about from reviews.

## 1. What they hate

1. **Caps on adding expenses in the free version.** Splitwise limits free users to a few
   expenses a day, with waiting periods. About 55 Splitwise reviews and comments; 2 sources.
  - "even adding an expense comes with subscription prompts, forced waiting periods, and daily limits. It’s a calculator, not AI. Why limit basic functionality?" (Splitwise, IN, 1★, 2026-11-18) [source](https://itunes.apple.com/in/rss/customerreviews/page=1/id=458023433/sortBy=mostRecent/json) (review 14804744464)
  - "Putting a limit on the number of expenses users can add and using that restriction to push customers toward the Pro subscription feels like a very poor product decision." (Splitwise, IN, 1★, 2026-07-22) [source](https://itunes.apple.com/in/rss/customerreviews/page=1/id=458023433/sortBy=mostRecent/json) (review 14335919511)
  - "they at some point throttled the free accounts to 4 transactions/day, which is painful." (Splitwise, HN, 2024-09-06) [source](https://news.ycombinator.com/item?id=41468132)

2. **Pushed to pay before or right after trying.** Pro pop-ups with no skip (Splitwise);
   a paywall before you can see the app at all (Tandem). About 28 reviews across 2 apps.
  - "Its irritating when you don’t want the pro version but the pop up persists without giving an option to skip" (Splitwise, IN, 1★, 2026-04-14) [source](https://itunes.apple.com/in/rss/customerreviews/page=2/id=458023433/sortBy=mostRecent/json) (review 13959280478)
  - "The app has you make an account and takes you to a paywall you can’t get passed." (Tandem, US, 1★, 2026-08-07) [source](https://itunes.apple.com/us/rss/customerreviews/page=1/id=1636705869/sortBy=mostRecent/json) (review 14400275590)
  - "3 days is barely enough to figure out the app and start using it, nevermind convincing 2 people to use it" (Tandem, US, 1★, 2025-01-25) [source](https://itunes.apple.com/us/rss/customerreviews/page=1/id=1636705869/sortBy=mostRecent/json) (review 12231823464)

3. **Charged after cancelling, or with no warning at the end of a trial.** About 19
   reviews, mostly Splitwise India, often naming ₹999.
  - "I cancelled the subscription during the trial period itself via Apple, however the amount of ₹999 was still charged to my account." (Splitwise, IN, 1★, 2026-01-09) [source](https://itunes.apple.com/in/rss/customerreviews/page=3/id=458023433/sortBy=mostRecent/json) (review 13615889858)
  - "Wanted to check out the free trial and they went ahead and charged me $59.9 without a warning email." (Splitwise, IN, 1★, 2026-06-12) [source](https://itunes.apple.com/in/rss/customerreviews/page=2/id=458023433/sortBy=mostRecent/json) (review 14174985468)

4. **Bank syncing that breaks** (the couples apps are built on it). About 65 Honeydue and
   Tandem reviews: accounts stop updating, transactions go missing or duplicate.
  - "This app would be great if the connection to the bank didn’t fail every few days." (Honeydue, US, 1★, 2026-06-10) [source](https://itunes.apple.com/us/rss/customerreviews/page=1/id=1157633945/sortBy=mostRecent/json) (review 14166252520)
  - "It’s impossible to budget with because random transactions never sync." (Honeydue, US, 1★, 2025-02-07) [source](https://itunes.apple.com/us/rss/customerreviews/page=2/id=1157633945/sortBy=mostRecent/json) (review 12284401523)

5. **Support that never answers.** About 67 Honeydue and Tandem reviews; both read as
   abandoned to their users.
  - "No one answers their support emails. It’s just a black hole." (Honeydue, US, 1★, 2026-01-18) [source](https://itunes.apple.com/us/rss/customerreviews/page=1/id=1157633945/sortBy=mostRecent/json) (review 13649011453)
  - "bugs not getting fixed, no support team at all." (Tandem, US, 1★, 2025-11-20) [source](https://itunes.apple.com/us/rss/customerreviews/page=1/id=1636705869/sortBy=mostRecent/json) (review 13421254855)

6. **Ads in a money app.** About 21 Splitwise reviews.
  - "For every little expenses i have to watch ad and also limiting the entries" (Splitwise, IN, 1★, 2026-07-27) [source](https://itunes.apple.com/in/rss/customerreviews/page=1/id=458023433/sortBy=mostRecent/json) (review 14353971365)

7. **Settling up doesn't pay anyone.** In India people expect to tap through to a UPI app.
   About 22 Splitwise reviews and comments mention UPI, GPay, PhonePe, cards or paying in-app.
  - "I thought for the split clear it will redirect to google pay or phone pe it does not do that" (Splitwise, IN, 1★, 2026-04-24) [source](https://itunes.apple.com/in/rss/customerreviews/page=2/id=458023433/sortBy=mostRecent/json) (review 13992217319)
  - "Add to pay direct through any gateway" (Splitwise, IN, 4★, 2026-05-16) [source](https://itunes.apple.com/in/rss/customerreviews/page=2/id=458023433/sortBy=mostRecent/json) (review 14071482991)
  - "Moving to Gpay Split, dont want to use split wise due to its fee." (Splitwise, IN, 1★, 2026-06-30) [source](https://itunes.apple.com/in/rss/customerreviews/page=2/id=458023433/sortBy=mostRecent/json) (review 14248125069)

## 2. What is missing

1. **Reports that show who paid what, and trends over time.** About 19 reviews across 3 apps.
  - "Doesn’t showcase amount paid by individuals in total" (Splitwise, IN, 1★, 2026-08-03) [source](https://itunes.apple.com/in/rss/customerreviews/page=1/id=458023433/sortBy=mostRecent/json) (review 14384504933)
  - "much more functionality can be added like reports, who spent how much can be useful." (Splitwise, IN, 4★, 2026-01-28) [source](https://itunes.apple.com/in/rss/customerreviews/page=3/id=458023433/sortBy=mostRecent/json) (review 13687564698)
  - "reports are basic, there is no month over month or Trent view." (Honeydue, US, 3★, 2025-08-18) [source](https://itunes.apple.com/us/rss/customerreviews/page=2/id=1157633945/sortBy=mostRecent/json) (review 13034125833)
  - "there’s no way to budget annually or see your expenses overtime." (Honeydue, US, 1★, 2024-08-28) [source](https://itunes.apple.com/us/rss/customerreviews/page=3/id=1157633945/sortBy=mostRecent/json) (review 11662129725)

2. **Your own categories.** About 32 reviews mention categories; several ask for custom ones by name.
  - "please allow users to add their own  categories themselves" (Splitwise, IN, 4★, 2026-01-03) [source](https://itunes.apple.com/in/rss/customerreviews/page=3/id=458023433/sortBy=mostRecent/json) (review 13588619888)
  - "would like it a lot more if we could create our own categories." (Tandem, US, 3★, 2025-01-14) [source](https://itunes.apple.com/us/rss/customerreviews/page=1/id=1636705869/sortBy=mostRecent/json) (review 12183757610)
  - "I love this app but I would be great if the developers would to add custom categories." (Honeydue, US, 3★, 2025-07-05) [source](https://itunes.apple.com/us/rss/customerreviews/page=2/id=1157633945/sortBy=mostRecent/json) (review 12857054390)

3. **Budgets and goals set together.** About 32 reviews.
  - "why is there no way to SET a budget or financial goals?" (Honeydue, US, 1★, 2025-04-16) [source](https://itunes.apple.com/us/rss/customerreviews/page=2/id=1157633945/sortBy=mostRecent/json) (review 12549857128)

4. **Linking the two partners without getting stuck.** About 8 reviews (thin, but every
   one is a couple that gave up at the first step).
  - "my wife and I each create an account only to realize that one person needs to create the account and then invite the other person." (Honeydue, US, 3★, 2024-07-29) [source](https://itunes.apple.com/us/rss/customerreviews/page=3/id=1157633945/sortBy=mostRecent/json) (review 11550228960)
  - "Setup accounts, both me and my girlfriend did, and we couldn’t get them to link." (Tandem, US, 1★, 2025-08-12) [source](https://itunes.apple.com/us/rss/customerreviews/page=1/id=1636705869/sortBy=mostRecent/json) (review 13008119960)
  - "Once I accept the invitation on my dashboard everything was zero zero." (Honeydue, US, 1★, 2025-08-02) [source](https://itunes.apple.com/us/rss/customerreviews/page=2/id=1157633945/sortBy=mostRecent/json) (review 12968777288)

5. **Both phones, any platform.** About 9 reviews (thin): Tandem is iPhone only.
  - "we are a split Apple/Android household." (Tandem, US, 1★, 2025-01-17) [source](https://itunes.apple.com/us/rss/customerreviews/page=1/id=1636705869/sortBy=mostRecent/json) (review 12195511397)

6. **Choosing light or dark yourself.** 3 reviews, one source (thin).
  - "Let the individual user decide which mode they want" (Splitwise, IN, 1★, 2026-05-19) [source](https://itunes.apple.com/in/rss/customerreviews/page=2/id=458023433/sortBy=mostRecent/json) (review 14083014460)

7. **Accessibility with VoiceOver.** 1 review (thin), but from someone who paid and couldn't use it.
  - "the app having a lot of accessibility issues to use it with voiceover screen reader." (Splitwise, IN, 1★, 2026-01-15) [source](https://itunes.apple.com/in/rss/customerreviews/page=3/id=458023433/sortBy=mostRecent/json) (review 13635955861)

## 3. What is unsolved (positioning)

1. **Splitting apps are built for trips and flatmates, not a couple's everyday life.**
   Splitwise's own fans describe trips, college and roommates; its caps punish exactly
   the daily logging a couple does. Evidence: the cap theme above (about 55), plus:
  - "I occasionally go on a trip with friends which requires sharing expenses and for this use case I cannot pay." (Splitwise, IN, 1★, 2026-07-30) [source](https://itunes.apple.com/in/rss/customerreviews/page=1/id=458023433/sortBy=mostRecent/json) (review 14367600443)
  - "This app is super helpful for bachelors who live in a shared apartment." (Splitwise, IN, 4★, 2026-07-07) [source](https://itunes.apple.com/in/rss/customerreviews/page=2/id=458023433/sortBy=mostRecent/json) (review 14276382882)

2. **Couples apps ask for your bank login, then break.** Honeydue and Tandem rest on bank
   syncing; when it fails, the whole app fails, and some people won't link a bank at all.
  - "When you can connect your bank accounts, this app is great. When you can’t, it’s useless." (Honeydue, US, 3★, 2024-07-03) [source](https://itunes.apple.com/us/rss/customerreviews/page=3/id=1157633945/sortBy=mostRecent/json) (review 11452022254)
  - "Very sus that you really can’t use the app unless you link your bank." (Honeydue, US, 1★, 2024-07-27) [source](https://itunes.apple.com/us/rss/customerreviews/page=3/id=1157633945/sortBy=mostRecent/json) (review 11542699126)

3. **Nobody serves Indian couples.** The couples apps reviewed here are built around US
   bank syncing; Splitwise in India is resented for ₹999 to ₹1,399 a year, and its
   reviewers say settling up doesn't hand off to a UPI app.
  - "I have to pay rs 1399 for for year very bad don’t purchase my suggestion" (Splitwise, IN, 1★, 2026-12-12) [source](https://itunes.apple.com/in/rss/customerreviews/page=1/id=458023433/sortBy=mostRecent/json) (review 14906379423)

4. **Ending things.** Thin (3 reviews), but serious when it happens.
  - "if you break up with your significant other, the app has no way to separate you" (Honeydue, US, 2★, 2026-06-22) [source](https://itunes.apple.com/us/rss/customerreviews/page=1/id=1157633945/sortBy=mostRecent/json) (review 14213734094)

## 4. Fix plan

Ranked by evidence times how cheap it is. "Have" means the app already does it; the
review evidence says to keep it and say so loudly.

| # | change | size | skill | evidence |
| --- | --- | --- | --- | --- |
| 1 | **Pay your partner by UPI from Settle up.** Each partner saves a UPI ID; Settle up opens their UPI app with the amount filled in, then asks "Did it go through?" before recording. No money passes through the app. | M | `/replica-build` (S16, profile) | hate #7, about 22 |
| 2 | **Join your partner even if you started on your own.** If you set up a couple alone and your partner hasn't joined it, accepting their invite offers to bring your expenses across and close your empty space, instead of refusing. | S | `/replica-backend`, `/replica-build` (F02) | missing #4, about 8 |
| 3 | **Your own categories** (S30): add, rename, recolour, hide; budgets per category. | M | `/replica-build` | missing #2, about 32 |
| 4 | **Finish the yearly report**: each month's spending and who paid what, month by month, plus a month-over-month trend on Insights. | S | `/replica-build` (S20) | missing #1, about 19 |
| 5 | **Help that answers**: "Help and feedback" in Settings, with a written reply promise (e.g. within 2 working days) and the app version attached. Staffing it is a launch decision. | S | `/replica-build`, `/replica-launch` | hate #5, about 67 |
| 6 | **Billing that never surprises**: no card for the trial (have), nothing charged when it ends (have), a reminder 3 days before each renewal, cancel in two taps, the price shown before sign-up. | S | `/replica-launch` | hate #3, about 19 |
| 7 | **Light / dark / system switch** in Settings. | S | `/replica-build` | missing #6, 3 (thin) |
| have | Unlimited logging on the free plan, no ads, no blocking pop-ups | — | keep; make it a test | hate #1, #2, #6 |
| have | No bank login needed: you log in 3 taps; works offline | — | keep; say it | unsolved #2 |
| have | Works on Android, iPhone and the web (installable web app) | — | keep | missing #5 |
| have | A safe way to unlink, with a 30-day copy each | — | keep | unsolved #4 |
| have | Settle-up reminders at the end of a period; budgets; goals planned | — | keep | |

Rows 1 to 7 are added to `replica/features.csv` with `original = no`.

## 5. The angle

**A. Free that stays free.**
For Indian couples who are tired of daily limits, Pro pop-ups and surprise ₹999 charges
just to note who paid for dinner, this app lets you log every expense free, forever, and
settle up with your UPI app in one tap.
Evidence: caps (about 55), pushed to pay (about 28), charged after cancelling (about 19),
UPI (about 22); 2 sources.

**B. No bank login, nothing to break.**
For couples who tried a couples-money app that needed their bank login and then stopped
syncing, this app needs no bank access: either of you logs an expense in a few seconds and
the other sees it at once.
Evidence: bank sync (about 65) and support (about 67), Honeydue and Tandem; App Store only,
so one source.

**C. Understand your money together, not just who owes whom.**
For couples who want to see where the month went, not only settle debts, this app shows
who paid what, where it went and how this month compares.
Evidence: reports (about 19), categories (about 32), budgets and goals (about 32).

**Recommended: A**, with C as the voice of the product. A has the most evidence, it's
specific to India where you launch, and it costs nothing to keep true because the free plan
already works this way. B is a strong second line on the landing page.

Don't name Splitwise, Honeydue or Tandem in the app name, ads or store listing. A factual
comparison page is a question for a lawyer in India. Reviewers' words are research only:
never put them on the landing page as testimonials.
