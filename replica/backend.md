# Backend

The app now runs on a real backend when the Supabase keys are set, and on
the in-browser demo when they're not. Everything below was built and tested
against Supabase running locally (`npx supabase start`). Nothing has been
deployed, and no account was created on any service: you create those (see
"What you set up" at the end).

## What's built

| part | how | tested |
| --- | --- | --- |
| sign-in | Supabase Auth, 6-digit email code (10 minutes), own email template; sign out, and sign out on all devices | `e2e/backend-loop.mjs`: real codes read from the local mailbox |
| sessions | `@supabase/ssr` cookies; short-lived access token, rotating refresh token; server routes verify the user with the auth server, not just the cookie | |
| database | `supabase/migrations/20261210000000_initial.sql` (the tested schema): 26 tables, RLS on every one, writes only through checked functions | 186 behaviour checks (`replica/tests/run.sh`) |
| live sync | private Realtime channels `couple:{id}` and `member:{id}`; they carry "something changed", never amounts, and each phone re-reads through RLS | partner's phone shows a new expense in about 0.2 s |
| isolation | RLS + membership checks in every function + Realtime authorisation | `e2e/isolation.mjs`: another couple and a signed-out visitor get 0 rows from 18 tables and views, 14 functions refuse, the live channel refuses; a private expense is hidden from the partner |
| payments | Razorpay Subscriptions, test mode: `/api/billing/checkout`, `/api/billing/cancel` (one tap), `/api/webhooks/razorpay` | `e2e/routes.mjs`: signature, replay, out-of-order events, Premium on/off; a real test payment needs your keys |
| plans | S33 screen: plan, trial end, renewal date, upgrade, cancel; one subscription covers both partners | |
| email | sign-in codes only, through Supabase Auth; production SMTP is Resend from your domain | |
| push | `/api/hooks/activity`, called by the database (pg_net, secret in Vault) for every activity row; Web Push with VAPID; skips the person who acted, private items go to their owner only, notification settings and quiet hours respected, dead devices removed | routing tested with two devices; the phone side (service worker, turn-on prompt) isn't built yet |
| jobs | pg_cron: recurring expenses (15 min), bill reminders (hourly), weekly summary (Mon 09:00 IST), cleanup (03:15 IST). `/api/cron/daily` (Vercel Cron, 04:00 IST): reconcile subscriptions with Razorpay, remove storage of purged couples, drop failing push devices | cron route auth and run tested |
| export | `/api/export?format=csv\|json`, read as the caller (RLS), formula-safe CSV, free on every plan | partner's export excludes your private items |
| account deletion | `/api/account/delete`: cancels billing you pay for, closes the shared space (partner keeps 30 days to download), deletes your photo and login | tested end to end |

All times are stored in UTC and shown in the couple's time zone (default
Asia/Kolkata).

## Integrations

| integration | API | scopes | review | limits |
| --- | --- | --- | --- | --- |
| Razorpay Subscriptions | REST `api.razorpay.com/v1` + Checkout.js + webhooks | your key id and secret | **Activate your account** (KYC, website with pricing, terms, refund and privacy pages) before live mode; **UPI AutoPay / subscriptions** may need enabling by Razorpay support | webhooks retried for 24 h; daily reconcile catches misses |
| Resend (via Supabase SMTP) | SMTP | API key | verify your domain (SPF, DKIM, then DMARC) | free tier 3,000 emails a month, 100 a day |
| Web Push | VAPID, the `web-push` library | none | none; on iPhone only after "Add to Home Screen" (iOS 16.4+) | |
| Google sign-in (later) | Supabase Auth Google provider | `openid email profile` only | basic scopes need no Google verification, but the consent screen needs your app name, domain and privacy link | |

No integration with Splitwise or Couplesplit: only the Splitwise CSV export a
user downloads themselves (import, not built yet).

## Security checklist

- [x] secrets only in env vars, `.env*` in `.gitignore` (`.env.example` has names, no values), nothing in client bundles. Checked: none of the 5 server secrets appear in the browser files of a production build. GitHub's secret scanner is on and blocked one test key during this step; it was removed before pushing.
- [x] input validated on the server: zod on every route (unknown fields refused, 10 KB body limit); every database function checks its own input and membership.
- [x] authorisation checked on every read and write, tested with a second user: `e2e/isolation.mjs`. Cookie routes also refuse requests from other sites (origin check).
- [x] rate limits on auth, sign-up and anything that sends email or SMS: Supabase Auth limits code emails and verifications per hour and per IP; a new code at most every 30 s; joining by code is limited to 10 wrong tries per 15 minutes. The app sends no other email or SMS. Add a firewall rate rule on `/api/*` at deploy.
- [x] webhooks verify signatures: Razorpay HMAC-SHA256 over the raw body, compared in constant time; the push hook and the cron job check shared secrets the same way.
- [x] uploads: private buckets, 2 MB limit, JPEG/PNG/WebP only, files kept per couple folder and readable only by that couple (tested). The upload screens themselves come later.
- [x] no user data in URLs or logs: URLs carry only random ids and the invite token; the app logs nothing about people or money. Activity events over Realtime contain no amounts or names.
- [x] dependencies audited: `npm audit` reports 0 vulnerabilities.
- [ ] privacy policy lists every processor: not written yet (it's part of `/replica-launch`). The processors to list: **Supabase** (database, sign-in, storage; Mumbai region), **Vercel** (hosting), **Razorpay** (payments), **Resend** (sign-in emails), and the browser push services (Google, Apple, Mozilla) that carry notifications.

## Honest gaps

- **Not deployed.** Tested only on local Supabase; `/replica-deploy` does production.
- **No real test payment yet.** It needs your Razorpay test keys and two plans.
- **Push on the phone side**: the service worker, install prompt and "turn on notifications" step belong to the installable-app work (M2 part 2j), along with the offline outbox.
- **Google sign-in**: needs your Google Cloud OAuth client.
- **Photos**: storage rules are in place and tested; the picker and upload screens aren't built.
- **India's DPDP Act**: consent notice, a grievance contact and data-processing terms with each processor need a lawyer before launch. GST on subscriptions needs an accountant.

## What you set up (Claude doesn't create accounts or handle your keys)

1. **Supabase**: a project in the Mumbai region, then the steps in `supabase/README.md` (schema, keys, email template, Resend SMTP, push hook, backups on Pro).
2. **Razorpay** (test mode): API keys (`rzp_test_...`), a monthly and a yearly plan, and a webhook to `/api/webhooks/razorpay` for `subscription.*` events with a secret you choose.
3. **Resend**: verify your sending domain and make an API key (it goes into Supabase's SMTP settings, not into the app).
4. **VAPID keys**: `npx web-push generate-vapid-keys`.
5. **Two secrets you make up** (`openssl rand -hex 32`): `PUSH_HOOK_SECRET` and `CRON_SECRET`.
6. Put the values in `.env.local` on your computer, or in Vercel's environment variables when you deploy. `.env.example` lists every name.
