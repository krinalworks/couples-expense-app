# couples-expense-app

A mobile-first app for couples to log shared expenses in seconds, see who paid
what, and understand their spending together. Installable web app (PWA) first,
INR first. Built for many couples, with each couple's data kept separate.

## What's here

| Path | What it is |
| --- | --- |
| `replica/recon.md` | Research: screens, flows and features of similar apps |
| `replica/features.csv` | Feature list with priorities |
| `replica/architecture.md` | Stack, API, risky parts and build order |
| `replica/schema.sql` | Postgres schema with row-level security (Supabase) |
| `replica/tests/` | Database tests (`run.sh`, 186 checks) |
| `replica/backend.md` | What the backend does, the security checklist, and what you set up |
| `supabase/` | The database migration, sign-in email, and setup steps (`supabase/README.md`) |
| `app/api/` | Server routes: payments, payment webhook, export, account deletion, push, daily job |
| `e2e/` | End-to-end tests (demo and real backend) |
| `replica/design/` | Design tokens, component specs, contrast reports, screenshots |
| `components/ui/` | UI components and charts |
| `app/design/` | `/design` page showing every component in every state |

`replica/screens/` holds reference screenshots of other apps for comparison
only. They are never used in the app.

## Run it

```bash
npm install
npm run dev
```

Without any keys it runs as a demo in your browser (sample data, code
123456). To run it on the real backend locally, start Supabase and fill
`.env.local` from `.env.example`; `supabase/README.md` has the steps.
Then open http://localhost:3000.

The accent colour is a placeholder until the brand is chosen.
