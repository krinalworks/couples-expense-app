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

Then open http://localhost:3000/design.

The accent colour is a placeholder until the brand is chosen.
