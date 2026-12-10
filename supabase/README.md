# Supabase

The database, sign-in, live sync and file storage. The whole schema is one
migration: `migrations/20261210000000_initial.sql` (a copy of
`replica/schema.sql`; keep them the same, or make later changes as new
migration files).

## Run it on your computer

Needs Docker.

```bash
npx supabase start          # database, auth, realtime, storage, local mailbox
cp .env.example .env.local  # then fill the Supabase lines from `npx supabase status`
npm run build && npx next start
```

Sign-in emails don't leave your computer: open the local mailbox at
http://127.0.0.1:54324 to read the code.

Tests (with the app running on port 3100 and `.env.local` loaded):

```bash
set -a; . ./.env.local; set +a
BASE=http://localhost:3100 node e2e/backend-loop.mjs   # two phones, real codes, live sync
node e2e/isolation.mjs                                 # a second couple gets nothing back
BASE=http://localhost:3100 node e2e/routes.mjs         # payments webhook, export, push, delete
```

## Your hosted project (you create it; Claude never signs up for you)

1. **Create the project** at supabase.com. Region: **Mumbai (ap-south-1)**,
   so data stays close to your users and in India.
2. **Apply the schema**: `npx supabase link --project-ref <ref>` then
   `npx supabase db push`.
3. **Keys**: Project Settings > API Keys. Put the URL and publishable key in
   `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and
   the secret key in `SUPABASE_SECRET_KEY` (server only, never in the browser).
4. **Sign-in email**: Authentication > Sign In / Providers > Email: keep
   "Confirm email" on, set the OTP length to 6 and the expiry to 600 seconds.
   Authentication > Emails > Templates > Magic Link: paste
   `templates/sign-in-code.html`, subject "Your sign-in code".
5. **Send email from your own domain (Resend)**: create a Resend account,
   verify your domain (SPF and DKIM records), make an API key, then in
   Authentication > Emails > SMTP Settings: host `smtp.resend.com`, port 465,
   user `resend`, password = the Resend API key, sender
   `no-reply@<your domain>`. Supabase's built-in mailer only sends a few
   emails an hour and is for testing.
6. **Rate limits**: Authentication > Rate Limits. Keep "emails sent" low per
   hour per user (the defaults are fine to start).
7. **URL configuration**: Authentication > URL Configuration: Site URL =
   your domain; add it to the redirect list.
8. **Push hook**: tell the database where to send notification requests, in
   the SQL editor (use your domain, and the same secret as `PUSH_HOOK_SECRET`):

   ```sql
   insert into public.app_config (key, value)
   values ('push_hook_url', 'https://<your domain>/api/hooks/activity')
   on conflict (key) do update set value = excluded.value;
   select vault.create_secret('<PUSH_HOOK_SECRET>', 'push_hook_secret');
   ```

9. **Backups**: Database > Backups. Daily backups are on for paid plans
   (Pro and up); the free plan has none, so move to Pro before launch, and
   consider Point-in-Time Recovery once couples rely on it.
10. **Google sign-in (later)**: needs your own Google Cloud OAuth client
    (Authentication > Sign In / Providers > Google). Only the basic
    `openid email profile` scopes, which don't need Google's app review.
