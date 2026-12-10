-- =============================================================================
-- schema.sql: couples expense app (product name not chosen yet)
--
-- Target:   Supabase Postgres 15+, Mumbai region (ap-south-1).
-- Tested:   Postgres 16 with stubs for Supabase's auth, realtime, storage,
--           cron, net and vault schemas (see replica/tests/).
--
-- Access rules (one model, everywhere):
--   * Row level security is on for every table. A signed-in user can SELECT
--     only rows of their one active couple. Private personal expenses are
--     visible only to their owner.
--   * Clients never INSERT/UPDATE/DELETE money tables directly. Every write
--     goes through a SECURITY DEFINER function below that checks membership
--     itself, computes splits on the server and keeps rows consistent.
--   * Composite foreign keys (id, couple_id) make it impossible for a row to
--     point at another couple's member, category or expense.
--
-- Money:    bigint minor units (paise) + ISO 4217 code. Never floats.
-- Time:     dates people think in (spent_on, budget months) are `date` in the
--           couple's time zone. Instants are timestamptz (UTC).
-- Errors:   functions raise SQLSTATE 'PTnnn'; PostgREST turns that into HTTP
--           status nnn (PT400 bad input, PT401, PT402 premium required,
--           PT403, PT404, PT409 conflict).
-- =============================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto   with schema extensions;
create extension if not exists pg_trgm    with schema extensions;
create extension if not exists btree_gist with schema extensions;
create extension if not exists pg_cron;                     -- schedules jobs (cron schema)
create extension if not exists pg_net     with schema extensions; -- push hook calls out (net schema)

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- =============================================================================
-- 1. Tables
-- =============================================================================

-- Account-level defaults. The couple-facing identity (name, photo, colour,
-- gender) lives on members, so a placeholder partner can have one too.
create table public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  display_name  text check (char_length(display_name) between 1 and 40),
  locale        text not null default 'en-IN',
  upi_id        text check (upi_id ~ '^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,63}$'),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.couples (
  id                      uuid primary key default gen_random_uuid(),
  name                    text check (char_length(name) <= 60),
  base_currency           char(3) not null default 'INR' check (base_currency ~ '^[A-Z]{3}$'),
  timezone                text not null default 'Asia/Kolkata',
  settle_period           text not null default 'monthly'
                            check (settle_period in ('monthly', 'semi_monthly', 'biweekly')),
  period_anchor           date,              -- a payday, for biweekly periods
  personal_space_enabled  boolean not null default false,   -- off until a couple turns it on
  status                  text not null default 'active' check (status in ('active', 'unlinked')),
  created_by              uuid references auth.users(id) on delete set null,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  unlinked_at             timestamptz,
  constraint biweekly_needs_anchor check (settle_period <> 'biweekly' or period_anchor is not null),
  constraint unlinked_has_time check ((status = 'unlinked') = (unlinked_at is not null))
);
create index couples_unlinked_at on public.couples (unlinked_at) where status = 'unlinked';

-- Exactly two per couple: slot 1 created the couple, slot 2 is the partner.
-- user_id is null while the partner has not joined (placeholder).
create table public.members (
  id                    uuid primary key default gen_random_uuid(),
  couple_id             uuid not null references public.couples(id) on delete cascade,
  user_id               uuid references auth.users(id) on delete set null,
  slot                  smallint not null check (slot in (1, 2)),
  display_name          text not null check (char_length(display_name) between 1 and 40),
  avatar_path           text,
  colour                text not null default 'teal' check (colour ~ '^[a-z_]{2,20}$'),  -- design token name
  gender                text check (gender in ('woman', 'man', 'non_binary', 'self_described', 'prefer_not')),
  gender_label          text check (char_length(gender_label) <= 30),
  share_personal_total  boolean not null default true,   -- partner may see my monthly personal total
  joined_at             timestamptz,
  left_at               timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (couple_id, slot),
  unique (id, couple_id),
  constraint label_only_when_self_described check (gender_label is null or gender = 'self_described'),
  constraint joined_when_linked check (user_id is null or joined_at is not null)
);
-- One active couple per account.
create unique index members_one_active_couple on public.members (user_id)
  where user_id is not null and left_at is null;

-- History of split rules. Expenses keep the shares computed when saved, and a
-- backdated expense uses the rule in force on its date. Rules only start today
-- or later, so the past never changes.
create table public.split_rules (
  id                  uuid primary key default gen_random_uuid(),
  couple_id           uuid not null references public.couples(id) on delete cascade,
  effective_from      date not null,
  mode                text not null check (mode in ('equal', 'income', 'custom', 'tracking_only')),
  slot1_bps           integer not null check (slot1_bps between 0 and 10000),  -- slot 1's share, 5000 = 50%
  slot1_income_minor  bigint check (slot1_income_minor >= 0),
  slot2_income_minor  bigint check (slot2_income_minor >= 0),
  created_by          uuid references auth.users(id) on delete set null,
  created_at          timestamptz not null default now(),
  unique (couple_id, effective_from),
  constraint equal_is_half check (mode <> 'equal' or slot1_bps = 5000),
  constraint income_has_incomes check (
    mode <> 'income' or (slot1_income_minor is not null and slot2_income_minor is not null
                         and slot1_income_minor + slot2_income_minor > 0))
);

create table public.invites (
  id           uuid primary key default gen_random_uuid(),
  couple_id    uuid not null references public.couples(id) on delete cascade,
  token_hash   bytea not null unique,                         -- sha256 of the link token
  code         text not null check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),  -- no I, O, 0, 1
  created_by   uuid references auth.users(id) on delete set null,
  expires_at   timestamptz not null default now() + interval '7 days',
  accepted_by  uuid references auth.users(id) on delete set null,
  accepted_at  timestamptz,
  revoked_at   timestamptz,
  created_at   timestamptz not null default now()
);
create unique index invites_one_open_per_couple on public.invites (couple_id)
  where accepted_at is null and revoked_at is null;
create unique index invites_open_code on public.invites (code)
  where accepted_at is null and revoked_at is null;

-- Rate limiting for invite codes (6 chars from 32 = about 1 billion codes).
create table public.invite_attempts (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references auth.users(id) on delete cascade,
  ok            boolean not null,
  attempted_at  timestamptz not null default now()
);
create index invite_attempts_recent on public.invite_attempts (user_id, attempted_at desc);

-- Built-in categories, copied into each couple when it is created.
create table public.category_templates (
  key     text primary key,
  name    text not null,
  icon    text not null,
  colour  text not null,
  kind    text check (kind in ('fixed', 'variable', 'extra')),
  sort    integer not null
);

create table public.categories (
  id            uuid primary key default gen_random_uuid(),
  couple_id     uuid not null references public.couples(id) on delete cascade,
  parent_id     uuid,
  template_key  text references public.category_templates(key) on delete set null,
  name          text not null check (char_length(name) between 1 and 30),
  icon          text not null,
  colour        text not null,
  kind          text check (kind in ('fixed', 'variable', 'extra')),
  sort          integer not null default 0,
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (id, couple_id),
  -- no action (checked at end of statement) so a couple delete can cascade
  foreign key (parent_id, couple_id) references public.categories(id, couple_id) on delete no action
);
create unique index categories_unique_name on public.categories (couple_id, lower(name))
  where archived_at is null;
create index categories_by_couple on public.categories (couple_id, sort);
create index categories_parent on public.categories (parent_id);

create table public.recurring_rules (
  id                  uuid primary key default gen_random_uuid(),
  couple_id           uuid not null references public.couples(id) on delete cascade,
  title               text check (char_length(title) <= 80),
  amount_minor        bigint not null check (amount_minor > 0 and amount_minor <= 10000000000),
  currency            char(3) not null check (currency ~ '^[A-Z]{3}$'),
  category_id         uuid not null,
  paid_by             uuid not null,
  scope               text not null check (scope in ('shared', 'personal')),
  is_private          boolean not null default false,
  split_kind          text not null check (split_kind in
                        ('rule', 'equal', 'percent', 'exact', 'shares', 'treat', 'on_behalf', 'none')),
  split_params        jsonb,
  frequency           text not null check (frequency in ('weekly', 'fortnightly', 'monthly', 'yearly')),
  anchor_on           date not null,                     -- first occurrence; keeps day 31 stable
  next_index          integer not null default 0 check (next_index >= 0),
  next_due_on         date not null,
  end_on              date,
  remind_days_before  smallint check (remind_days_before between 0 and 14),
  auto_post           boolean not null default true,
  paused_at           timestamptz,
  created_by          uuid references auth.users(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  deleted_at          timestamptz,
  unique (id, couple_id),
  foreign key (paid_by, couple_id) references public.members(id, couple_id) on delete no action,
  foreign key (category_id, couple_id) references public.categories(id, couple_id) on delete no action,
  constraint private_is_personal check (not is_private or scope = 'personal'),
  constraint personal_not_split check ((scope = 'personal') = (split_kind = 'none')),
  constraint ends_after_start check (end_on is null or end_on >= anchor_on)
);
create index recurring_due on public.recurring_rules (next_due_on)
  where paused_at is null and deleted_at is null;
create index recurring_by_couple on public.recurring_rules (couple_id);
create index recurring_paid_by on public.recurring_rules (paid_by);
create index recurring_category on public.recurring_rules (category_id);

create table public.expenses (
  id                 uuid primary key default gen_random_uuid(),
  couple_id          uuid not null references public.couples(id) on delete cascade,
  client_id          uuid not null,                      -- idempotency key from the device
  amount_minor       bigint not null check (amount_minor > 0 and amount_minor <= 10000000000),
  currency           char(3) not null check (currency ~ '^[A-Z]{3}$'),
  fx_rate            numeric(20, 10) not null default 1 check (fx_rate > 0),
  amount_base_minor  bigint not null check (amount_base_minor > 0),
  title              text check (char_length(title) <= 80),
  note               text check (char_length(note) <= 1000),
  category_id        uuid not null,
  spent_on           date not null,
  spent_at           timestamptz,
  paid_by            uuid not null,
  scope              text not null check (scope in ('shared', 'personal')),
  owner_member_id    uuid,
  is_private         boolean not null default false,
  split_kind         text not null check (split_kind in
                       ('rule', 'equal', 'percent', 'exact', 'shares', 'treat', 'on_behalf', 'none')),
  split_params       jsonb,
  recurring_rule_id  uuid references public.recurring_rules(id) on delete set null,
  receipt_path       text,
  source             text not null default 'manual' check (source in
                       ('manual', 'quick_add', 'recurring', 'import', 'auto_capture', 'shortcut')),
  version            integer not null default 1,
  created_by         uuid references auth.users(id) on delete set null,
  updated_by         uuid references auth.users(id) on delete set null,
  deleted_by         uuid references auth.users(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  deleted_at         timestamptz,
  unique (couple_id, client_id),
  unique (id, couple_id),
  foreign key (paid_by, couple_id) references public.members(id, couple_id) on delete no action,
  foreign key (owner_member_id, couple_id) references public.members(id, couple_id) on delete no action,
  foreign key (category_id, couple_id) references public.categories(id, couple_id) on delete no action,
  constraint personal_has_owner check ((scope = 'personal') = (owner_member_id is not null)),
  constraint owner_is_payer check (owner_member_id is null or owner_member_id = paid_by),
  constraint private_is_personal check (not is_private or scope = 'personal'),
  constraint personal_not_split check ((scope = 'personal') = (split_kind = 'none'))
);
create index expenses_feed on public.expenses (couple_id, spent_on desc, created_at desc, id desc)
  where deleted_at is null;
create index expenses_by_category on public.expenses (couple_id, category_id, spent_on)
  where deleted_at is null;
create index expenses_by_payer on public.expenses (paid_by, spent_on) where deleted_at is null;
create index expenses_owner on public.expenses (owner_member_id) where owner_member_id is not null;
create index expenses_category_fk on public.expenses (category_id);
create index expenses_recurring on public.expenses (recurring_rule_id) where recurring_rule_id is not null;
create index expenses_deleted on public.expenses (deleted_at) where deleted_at is not null;
create index expenses_search on public.expenses
  using gin ((coalesce(title, '') || ' ' || coalesce(note, '')) extensions.gin_trgm_ops);

-- Who paid and who owes, per expense, in the couple's base currency.
-- Shared expenses have exactly two rows that add up to amount_base_minor;
-- personal and tracking-only expenses have none.
create table public.expense_shares (
  expense_id  uuid not null,
  -- direct cascade, so purging a couple removes shares before members
  couple_id   uuid not null references public.couples(id) on delete cascade,
  member_id   uuid not null,
  paid_minor  bigint not null check (paid_minor >= 0),
  owed_minor  bigint not null check (owed_minor >= 0),
  primary key (expense_id, member_id),
  foreign key (expense_id, couple_id) references public.expenses(id, couple_id) on delete cascade,
  foreign key (member_id, couple_id) references public.members(id, couple_id) on delete no action
);
create index expense_shares_member on public.expense_shares (member_id);
create index expense_shares_couple on public.expense_shares (couple_id);

create table public.settlements (
  id              uuid primary key default gen_random_uuid(),
  couple_id       uuid not null references public.couples(id) on delete cascade,
  client_id       uuid not null,
  from_member_id  uuid not null,
  to_member_id    uuid not null,
  amount_minor    bigint not null check (amount_minor > 0 and amount_minor <= 10000000000),
  currency        char(3) not null check (currency ~ '^[A-Z]{3}$'),
  method          text not null check (method in ('upi', 'cash', 'bank', 'other')),
  settled_on      date not null,
  through_date    date,                      -- end of the period this closes, if any
  upi_ref         text check (char_length(upi_ref) <= 64),
  note            text check (char_length(note) <= 280),
  created_by      uuid references auth.users(id) on delete set null,
  deleted_by      uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  unique (couple_id, client_id),
  foreign key (from_member_id, couple_id) references public.members(id, couple_id) on delete no action,
  foreign key (to_member_id, couple_id) references public.members(id, couple_id) on delete no action,
  constraint two_different_people check (from_member_id <> to_member_id)
);
create index settlements_feed on public.settlements (couple_id, settled_on desc) where deleted_at is null;
create index settlements_from on public.settlements (from_member_id);
create index settlements_to on public.settlements (to_member_id);

-- A budget applies to every month from starts_month until ends_month (open).
-- Changing it closes the old row and starts a new one, so history stays true.
create table public.budgets (
  id                uuid primary key default gen_random_uuid(),
  couple_id         uuid not null references public.couples(id) on delete cascade,
  category_id       uuid,                           -- null = the overall monthly budget
  amount_minor      bigint not null check (amount_minor > 0 and amount_minor <= 10000000000),
  starts_month      date not null check (extract(day from starts_month) = 1),
  ends_month        date check (ends_month is null or (extract(day from ends_month) = 1 and ends_month >= starts_month)),
  alert_thresholds  smallint[] not null default '{80,90,100}',
  created_by        uuid references auth.users(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  foreign key (category_id, couple_id) references public.categories(id, couple_id) on delete cascade,
  -- one budget per category (and one overall) for any given month
  constraint budgets_no_overlap exclude using gist (
    couple_id with =,
    (coalesce(category_id, '00000000-0000-0000-0000-000000000000'::uuid)) with =,
    daterange(starts_month, coalesce(ends_month, 'infinity'::date), '[]') with &&)
);
create index budgets_category on public.budgets (category_id);

create table public.budget_alerts_sent (
  budget_id  uuid not null references public.budgets(id) on delete cascade,
  month      date not null,
  threshold  smallint not null,
  sent_at    timestamptz not null default now(),
  primary key (budget_id, month, threshold)
);

create table public.goals (
  id            uuid primary key default gen_random_uuid(),
  couple_id     uuid not null references public.couples(id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 40),
  icon          text not null default 'target',
  target_minor  bigint not null check (target_minor > 0 and target_minor <= 10000000000),
  currency      char(3) not null check (currency ~ '^[A-Z]{3}$'),
  target_on     date,
  status        text not null default 'active' check (status in ('active', 'reached', 'archived')),
  reached_at    timestamptz,
  created_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (id, couple_id)
);
create index goals_by_couple on public.goals (couple_id, status);

create table public.goal_contributions (
  id              uuid primary key default gen_random_uuid(),
  couple_id       uuid not null references public.couples(id) on delete cascade,
  goal_id         uuid not null,
  client_id       uuid not null,
  member_id       uuid not null,
  amount_minor    bigint not null check (amount_minor <> 0 and abs(amount_minor) <= 10000000000),  -- negative = withdrawal
  contributed_on  date not null,
  note            text check (char_length(note) <= 140),
  created_by      uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  unique (couple_id, client_id),
  foreign key (goal_id, couple_id) references public.goals(id, couple_id) on delete cascade,
  foreign key (member_id, couple_id) references public.members(id, couple_id) on delete no action
);
create index goal_contributions_goal on public.goal_contributions (goal_id) where deleted_at is null;
create index goal_contributions_member on public.goal_contributions (member_id);

create table public.recurring_reminders_sent (
  rule_id  uuid not null references public.recurring_rules(id) on delete cascade,
  due_on   date not null,
  sent_at  timestamptz not null default now(),
  primary key (rule_id, due_on)
);

-- The feed behind S26, push notifications and realtime. Append-only, so a
-- bigint identity (cheap, ordered) instead of a uuid.
create table public.activity (
  id                    bigint generated always as identity primary key,
  couple_id             uuid not null references public.couples(id) on delete cascade,
  actor_member_id       uuid,                  -- null = the system (recurring, alerts)
  visible_to_member_id  uuid,                  -- null = both partners
  type                  text not null check (type in (
                          'expense_added', 'expense_updated', 'expense_deleted', 'expense_restored',
                          'settlement_added', 'settlement_deleted', 'rule_changed', 'settings_changed',
                          'budget_alert', 'goal_reached', 'bill_due', 'bill_reminder',
                          'partner_joined', 'partner_left', 'weekly_summary')),
  entity_type           text not null check (entity_type in (
                          'expense', 'settlement', 'split_rule', 'member', 'couple', 'budget',
                          'goal', 'recurring_rule')),
  entity_id             uuid,
  diff                  jsonb not null default '{}',
  created_at            timestamptz not null default now(),
  foreign key (actor_member_id, couple_id) references public.members(id, couple_id) on delete no action,
  foreign key (visible_to_member_id, couple_id) references public.members(id, couple_id) on delete no action
);
create index activity_feed on public.activity (couple_id, created_at desc);
create index activity_actor on public.activity (actor_member_id);
create index activity_visible_to on public.activity (visible_to_member_id);

create table public.activity_reads (
  member_id     uuid primary key references public.members(id) on delete cascade,
  last_read_at  timestamptz not null default now()
);

create table public.push_subscriptions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users(id) on delete cascade,
  endpoint         text not null unique,
  p256dh           text not null,
  auth_key         text not null,
  user_agent       text,
  failure_count    smallint not null default 0,
  created_at       timestamptz not null default now(),
  last_success_at  timestamptz
);
create index push_subscriptions_user on public.push_subscriptions (user_id);

create table public.notification_prefs (
  user_id           uuid primary key references auth.users(id) on delete cascade,
  partner_activity  boolean not null default true,
  budget_alerts     boolean not null default true,
  bill_reminders    boolean not null default true,
  weekly_summary    boolean not null default true,
  quiet_start       time,
  quiet_end         time,
  updated_at        timestamptz not null default now()
);

-- Billing. The entitlement belongs to the couple, so both partners get
-- premium whichever of them pays, on any device.
create table public.plan_features (
  plan     text not null check (plan in ('free', 'premium')),
  feature  text not null,
  primary key (plan, feature)
);

create table public.subscriptions (
  id                        uuid primary key default gen_random_uuid(),
  couple_id                 uuid references public.couples(id) on delete set null,  -- keep billing records
  provider                  text not null check (provider in ('razorpay', 'app_store', 'play', 'manual')),
  provider_subscription_id  text not null,
  plan_code                 text not null,
  status                    text not null check (status in ('created', 'authenticated', 'active', 'pending',
                              'halted', 'paused', 'cancelled', 'completed', 'expired')),
  current_period_end        timestamptz,
  purchased_by              uuid references auth.users(id) on delete set null,
  last_event_at             timestamptz,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  unique (provider, provider_subscription_id)
);
create index subscriptions_couple on public.subscriptions (couple_id);
create index subscriptions_purchaser on public.subscriptions (purchased_by);

create table public.entitlement_grants (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null references public.couples(id) on delete cascade,
  source      text not null check (source in ('trial', 'referral', 'promo', 'manual')),
  starts_at   timestamptz not null default now(),
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now(),
  constraint ends_after_start check (expires_at > starts_at)
);
create index entitlement_grants_couple on public.entitlement_grants (couple_id, expires_at);

-- Webhook log: the unique key makes every webhook idempotent.
create table public.billing_events (
  id            uuid primary key default gen_random_uuid(),
  provider      text not null,
  event_id      text not null,
  event_type    text not null,
  payload       jsonb not null,
  received_at   timestamptz not null default now(),
  processed_at  timestamptz,
  error         text,
  unique (provider, event_id)
);

-- Server-only settings (push hook URL). Secrets live in Supabase Vault.
create table public.app_config (
  key    text primary key,
  value  text not null
);

-- updated_at triggers
do $$
declare t text;
begin
  foreach t in array array['profiles', 'couples', 'members', 'categories', 'recurring_rules', 'expenses',
                           'settlements', 'budgets', 'goals', 'subscriptions', 'notification_prefs'] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()',
                   t || '_touch', t);
  end loop;
end $$;

-- =============================================================================
-- 2. Seed data
-- =============================================================================

insert into public.category_templates (key, name, icon, colour, kind, sort) values
  ('groceries',      'Groceries',          'basket',        'green',  'variable', 10),
  ('rent',           'Rent',               'home',          'indigo', 'fixed',    20),
  ('utilities',      'Electricity & water','bolt',          'amber',  'fixed',    30),
  ('internet_phone', 'Internet & phone',   'wifi',          'sky',    'fixed',    40),
  ('household_help', 'Household help',     'hand',          'teal',   'fixed',    50),
  ('household',      'Household supplies', 'spray',         'lime',   'variable', 60),
  ('home_upkeep',    'Home upkeep',        'wrench',        'stone',  'variable', 70),
  ('eating_out',     'Eating out',         'utensils',      'orange', 'extra',    80),
  ('food_delivery',  'Food delivery',      'bike',          'red',    'extra',    90),
  ('coffee_snacks',  'Coffee & snacks',    'coffee',        'brown',  'extra',   100),
  ('fuel',           'Fuel',               'fuel',          'slate',  'variable',110),
  ('cabs',           'Cabs & autos',       'car',           'yellow', 'variable',120),
  ('transit',        'Metro & bus',        'train',         'blue',   'variable',130),
  ('vehicle',        'Vehicle',            'gauge',         'zinc',   'variable',140),
  ('health',         'Health & medicine',  'pill',          'rose',   'variable',150),
  ('fitness',        'Fitness',            'dumbbell',      'emerald','fixed',   160),
  ('personal_care',  'Personal care',      'sparkles',      'pink',   'variable',170),
  ('shopping',       'Shopping',           'bag',           'purple', 'extra',   180),
  ('clothing',       'Clothing',           'shirt',         'violet', 'extra',   190),
  ('entertainment',  'Entertainment',      'ticket',        'fuchsia','extra',   200),
  ('subscriptions',  'Subscriptions',      'repeat',        'cyan',   'fixed',   210),
  ('travel',         'Travel',             'plane',         'sky',    'extra',   220),
  ('gifts',          'Gifts',              'gift',          'rose',   'extra',   230),
  ('emi_loans',      'EMI & loans',        'landmark',      'indigo', 'fixed',   240),
  ('insurance',      'Insurance',          'shield',        'teal',   'fixed',   250),
  ('kids',           'Kids',               'baby',          'amber',  'variable',260),
  ('pets',           'Pets',               'paw',           'orange', 'variable',270),
  ('education',      'Education',          'book',          'blue',   'variable',280),
  ('donations',      'Donations',          'heart',         'red',    'extra',   290),
  ('other',          'Other',              'circle',        'gray',   'variable',999);

insert into public.plan_features (plan, feature)
select p, f
from unnest(array['free', 'premium']) p,
     unnest(array['logging', 'balance', 'settle', 'search', 'monthly_insights',
                  'budget_overall', 'budget_alerts', 'personal_space']) f
union all
select 'premium', f
from unnest(array['yearly_insights', 'category_budgets', 'goals', 'recurring', 'export',
                  'multi_currency', 'receipts']) f;

-- =============================================================================
-- 3. Membership helpers (used by RLS and every write)
-- =============================================================================

create or replace function public.my_couple_id() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select m.couple_id
  from public.members m
  join public.couples c on c.id = m.couple_id
  where m.user_id = auth.uid() and m.left_at is null and c.status = 'active'
  limit 1
$$;

create or replace function public.my_member_id() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select m.id
  from public.members m
  join public.couples c on c.id = m.couple_id
  where m.user_id = auth.uid() and m.left_at is null and c.status = 'active'
  limit 1
$$;

-- Returns the caller's member id in p_couple, or raises.
create or replace function public.require_member(p_couple uuid) returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_member uuid;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = 'PT401';
  end if;
  select m.id into v_member
  from public.members m
  join public.couples c on c.id = m.couple_id
  where m.couple_id = p_couple and m.user_id = auth.uid() and m.left_at is null and c.status = 'active';
  if v_member is null then
    raise exception 'not a member of this couple' using errcode = 'PT403';
  end if;
  return v_member;
end $$;

create or replace function public.couple_today(p_couple uuid) returns date
language sql stable security definer set search_path = public, pg_temp as $$
  select (now() at time zone c.timezone)::date from public.couples c where c.id = p_couple
$$;

create or replace function public.couple_plan(p_couple uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when exists (select 1 from public.subscriptions s
                 where s.couple_id = p_couple
                   and s.status in ('active', 'authenticated', 'pending')        -- pending = retrying a payment
                   and (s.current_period_end is null or s.current_period_end > now() - interval '3 days'))
      or exists (select 1 from public.entitlement_grants g
                 where g.couple_id = p_couple and now() >= g.starts_at and now() < g.expires_at)
    then 'premium' else 'free' end
$$;

create or replace function public.has_feature(p_couple uuid, p_feature text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.plan_features f
                 where f.plan = public.couple_plan(p_couple) and f.feature = p_feature)
$$;

create or replace function public.require_feature(p_couple uuid, p_feature text) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.has_feature(p_couple, p_feature) then
    raise exception 'premium_required: %', p_feature using errcode = 'PT402';
  end if;
end $$;

-- What the UI may show, for gating screens. One call per app start.
create or replace function public.couple_features(p_couple uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.require_member(p_couple);
  return jsonb_build_object(
    'plan', public.couple_plan(p_couple),
    'features', (select coalesce(jsonb_agg(f.feature order by f.feature), '[]')
                 from public.plan_features f where f.plan = public.couple_plan(p_couple)),
    'trial_ends_at', (select max(g.expires_at) from public.entitlement_grants g
                      where g.couple_id = p_couple and g.source = 'trial' and g.expires_at > now()));
end $$;

-- =============================================================================
-- 4. Row level security: SELECT only. Writes go through section 5.
-- =============================================================================

alter table public.profiles                 enable row level security;
alter table public.couples                  enable row level security;
alter table public.members                  enable row level security;
alter table public.split_rules              enable row level security;
alter table public.invites                  enable row level security;
alter table public.invite_attempts          enable row level security;
alter table public.category_templates       enable row level security;
alter table public.categories               enable row level security;
alter table public.recurring_rules          enable row level security;
alter table public.expenses                 enable row level security;
alter table public.expense_shares           enable row level security;
alter table public.settlements              enable row level security;
alter table public.budgets                  enable row level security;
alter table public.budget_alerts_sent       enable row level security;
alter table public.goals                    enable row level security;
alter table public.goal_contributions       enable row level security;
alter table public.recurring_reminders_sent enable row level security;
alter table public.activity                 enable row level security;
alter table public.activity_reads           enable row level security;
alter table public.push_subscriptions       enable row level security;
alter table public.notification_prefs       enable row level security;
alter table public.plan_features            enable row level security;
alter table public.subscriptions            enable row level security;
alter table public.entitlement_grants       enable row level security;
alter table public.billing_events           enable row level security;
alter table public.app_config               enable row level security;

-- (select fn()) is evaluated once per query, not once per row.
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid()
         or id in (select m.user_id from public.members m where m.couple_id = (select public.my_couple_id())));

create policy couples_read on public.couples for select to authenticated
  using (id = (select public.my_couple_id()));

create policy members_read on public.members for select to authenticated
  using (couple_id = (select public.my_couple_id()));

create policy split_rules_read on public.split_rules for select to authenticated
  using (couple_id = (select public.my_couple_id()));

create policy invites_read on public.invites for select to authenticated
  using (couple_id = (select public.my_couple_id()));

create policy category_templates_read on public.category_templates for select to authenticated
  using (true);

create policy categories_read on public.categories for select to authenticated
  using (couple_id = (select public.my_couple_id()));

create policy recurring_rules_read on public.recurring_rules for select to authenticated
  using (couple_id = (select public.my_couple_id())
         and (not is_private or paid_by = (select public.my_member_id())));

create policy expenses_read on public.expenses for select to authenticated
  using (couple_id = (select public.my_couple_id())
         and (not is_private or owner_member_id = (select public.my_member_id())));

create policy expense_shares_read on public.expense_shares for select to authenticated
  using (couple_id = (select public.my_couple_id()));

create policy settlements_read on public.settlements for select to authenticated
  using (couple_id = (select public.my_couple_id()));

create policy budgets_read on public.budgets for select to authenticated
  using (couple_id = (select public.my_couple_id()));

create policy goals_read on public.goals for select to authenticated
  using (couple_id = (select public.my_couple_id()));

create policy goal_contributions_read on public.goal_contributions for select to authenticated
  using (couple_id = (select public.my_couple_id()));

create policy activity_read on public.activity for select to authenticated
  using (couple_id = (select public.my_couple_id())
         and (visible_to_member_id is null or visible_to_member_id = (select public.my_member_id())));

create policy activity_reads_own on public.activity_reads for all to authenticated
  using (member_id = (select public.my_member_id()))
  with check (member_id = (select public.my_member_id()));

create policy push_subscriptions_own on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy notification_prefs_own on public.notification_prefs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy plan_features_read on public.plan_features for select to authenticated
  using (true);

create policy subscriptions_read on public.subscriptions for select to authenticated
  using (couple_id = (select public.my_couple_id()));

create policy entitlement_grants_read on public.entitlement_grants for select to authenticated
  using (couple_id = (select public.my_couple_id()));

-- invite_attempts, budget_alerts_sent, recurring_reminders_sent, billing_events
-- and app_config have RLS on and no policy: nobody but the server reads them.

-- =============================================================================
-- 5. Money and couple functions (all writes)
-- =============================================================================

create or replace function public.split_rule_on(p_couple uuid, p_on date) returns public.split_rules
language sql stable security definer set search_path = public, pg_temp as $$
  select r.* from public.split_rules r
  where r.couple_id = p_couple and r.effective_from <= p_on
  order by r.effective_from desc
  limit 1
$$;

-- Splits p_amount (base currency, minor units) between the two members.
-- Rounding: each side is floored and the leftover paisa (0 or 1) goes to
-- the payer, so the person who did not pay never owes an extra paisa.
create or replace function public.compute_shares(
  p_couple uuid, p_amount bigint, p_paid_by uuid, p_kind text, p_params jsonb, p_on date)
returns table (member_id uuid, paid_minor bigint, owed_minor bigint)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_m1    uuid;
  v_m2    uuid;
  v_rule  public.split_rules;
  v_bps   integer;
  v_s1    numeric;
  v_s2    numeric;
  v_o1    bigint;
  v_o2    bigint;
  v_rem   bigint;
begin
  select m.id into v_m1 from public.members m where m.couple_id = p_couple and m.slot = 1;
  select m.id into v_m2 from public.members m where m.couple_id = p_couple and m.slot = 2;
  if p_paid_by is distinct from v_m1 and p_paid_by is distinct from v_m2 then
    raise exception 'the payer is not in this couple' using errcode = 'PT400';
  end if;

  v_rule := public.split_rule_on(p_couple, p_on);
  if v_rule.mode = 'tracking_only' then
    return;                                    -- tracking-only couples keep no balance
  end if;

  case p_kind
    when 'rule' then
      v_bps := v_rule.slot1_bps;
    when 'equal' then
      v_bps := 5000;
    when 'percent' then
      v_bps := (p_params ->> 'slot1_bps')::integer;
      if v_bps is null or v_bps not between 0 and 10000 then
        raise exception 'slot1_bps must be 0 to 10000' using errcode = 'PT400';
      end if;
    when 'shares' then
      v_s1 := (p_params ->> 'slot1_shares')::numeric;
      v_s2 := (p_params ->> 'slot2_shares')::numeric;
      if v_s1 is null or v_s2 is null or v_s1 < 0 or v_s2 < 0 or v_s1 + v_s2 = 0 then
        raise exception 'shares must be zero or more and not both zero' using errcode = 'PT400';
      end if;
      v_o1 := floor(p_amount * v_s1 / (v_s1 + v_s2));
      v_o2 := floor(p_amount * v_s2 / (v_s1 + v_s2));
    when 'exact' then
      v_o1 := (p_params ->> 'slot1_owed_minor')::bigint;
      if v_o1 is null or v_o1 < 0 or v_o1 > p_amount then
        raise exception 'slot1_owed_minor must be between 0 and the amount' using errcode = 'PT400';
      end if;
      v_o2 := p_amount - v_o1;
    when 'treat' then                           -- I paid, nobody owes
      v_o1 := case when p_paid_by = v_m1 then p_amount else 0 end;
      v_o2 := p_amount - v_o1;
    when 'on_behalf' then                       -- I paid for my partner: they owe it all
      v_o1 := case when p_paid_by = v_m1 then 0 else p_amount end;
      v_o2 := p_amount - v_o1;
    else
      raise exception 'unknown split kind %', p_kind using errcode = 'PT400';
  end case;

  if v_bps is not null then
    v_o1 := floor(p_amount::numeric * v_bps / 10000);
    v_o2 := floor(p_amount::numeric * (10000 - v_bps) / 10000);
  end if;

  v_rem := p_amount - v_o1 - v_o2;
  if p_paid_by = v_m1 then v_o1 := v_o1 + v_rem; else v_o2 := v_o2 + v_rem; end if;

  return query values
    (v_m1, case when p_paid_by = v_m1 then p_amount else 0::bigint end, v_o1),
    (v_m2, case when p_paid_by = v_m2 then p_amount else 0::bigint end, v_o2);
end $$;

-- Defence in depth: shares always add up, whoever writes them.
create or replace function public.assert_shares_consistent() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_expense uuid;
  v_e       public.expenses;
  v_n       integer;
  v_paid    bigint;
  v_owed    bigint;
begin
  if tg_table_name = 'expenses' then
    v_expense := new.id;
  else
    v_expense := coalesce(new.expense_id, old.expense_id);
  end if;
  select * into v_e from public.expenses where id = v_expense;
  if v_e.id is null then
    return null;                               -- expense removed in the same transaction
  end if;
  select count(*), coalesce(sum(paid_minor), 0), coalesce(sum(owed_minor), 0)
    into v_n, v_paid, v_owed
  from public.expense_shares where expense_id = v_expense;
  if v_e.scope = 'personal' and v_n > 0 then
    raise exception 'personal expense % has shares', v_expense using errcode = '23514';
  end if;
  if v_n not in (0, 2) or (v_n = 2 and (v_paid <> v_e.amount_base_minor or v_owed <> v_e.amount_base_minor)) then
    raise exception 'shares of expense % do not add up to its amount', v_expense using errcode = '23514';
  end if;
  return null;
end $$;

create constraint trigger expense_shares_add_up
  after insert or update or delete on public.expense_shares
  deferrable initially deferred for each row execute function public.assert_shares_consistent();
create constraint trigger expenses_shares_add_up
  after update of amount_base_minor, scope on public.expenses
  deferrable initially deferred for each row execute function public.assert_shares_consistent();

-- ---------------------------------------------------------------- couples ---

-- S01-S05 in one call. p: {name?, timezone?, me: {display_name, colour?,
-- gender?, gender_label?}, partner: {display_name?, colour?, gender?},
-- split: {mode, slot1_bps?, slot1_income_minor?, slot2_income_minor?}}
create or replace function public.create_couple(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid     uuid := auth.uid();
  v_couple  uuid;
  v_mode    text := coalesce(p #>> '{split,mode}', 'equal');
  v_i1      bigint := (p #>> '{split,slot1_income_minor}')::bigint;
  v_i2      bigint := (p #>> '{split,slot2_income_minor}')::bigint;
  v_bps     integer;
begin
  if v_uid is null then
    raise exception 'sign in first' using errcode = 'PT401';
  end if;
  if public.my_couple_id() is not null then
    raise exception 'already_in_couple' using errcode = 'PT409';
  end if;
  if coalesce(char_length(trim(p #>> '{me,display_name}')), 0) not between 1 and 40 then
    raise exception 'your name must be 1 to 40 characters' using errcode = 'PT400';
  end if;

  v_bps := case v_mode
             when 'equal' then 5000
             when 'tracking_only' then 5000
             when 'custom' then (p #>> '{split,slot1_bps}')::integer
             when 'income' then case when coalesce(v_i1, 0) + coalesce(v_i2, 0) > 0
                                     then round(v_i1 * 10000.0 / (v_i1 + v_i2))::integer end
           end;
  if v_bps is null then
    raise exception 'split needs slot1_bps (custom) or both incomes (income)' using errcode = 'PT400';
  end if;

  insert into public.profiles (id, display_name)
  values (v_uid, p #>> '{me,display_name}')
  on conflict (id) do update set display_name = coalesce(public.profiles.display_name, excluded.display_name);

  insert into public.couples (name, timezone, created_by)
  values (nullif(trim(p ->> 'name'), ''), coalesce(p ->> 'timezone', 'Asia/Kolkata'), v_uid)
  returning id into v_couple;

  insert into public.members (couple_id, user_id, slot, display_name, colour, gender, gender_label, joined_at)
  values (v_couple, v_uid, 1, trim(p #>> '{me,display_name}'), coalesce(p #>> '{me,colour}', 'teal'),
          p #>> '{me,gender}', p #>> '{me,gender_label}', now());

  insert into public.members (couple_id, user_id, slot, display_name, colour, gender, gender_label)
  values (v_couple, null, 2, coalesce(nullif(trim(p #>> '{partner,display_name}'), ''), 'Partner'),
          coalesce(p #>> '{partner,colour}', 'coral'), p #>> '{partner,gender}', p #>> '{partner,gender_label}');

  -- The first rule covers all of the past, so backdated expenses have a rule.
  insert into public.split_rules (couple_id, effective_from, mode, slot1_bps, slot1_income_minor, slot2_income_minor, created_by)
  values (v_couple, date '1970-01-01', v_mode, v_bps, v_i1, v_i2, v_uid);

  insert into public.categories (couple_id, template_key, name, icon, colour, kind, sort)
  select v_couple, t.key, t.name, t.icon, t.colour, t.kind, t.sort from public.category_templates t;

  insert into public.notification_prefs (user_id) values (v_uid) on conflict do nothing;

  -- 14-day premium trial for the couple.
  insert into public.entitlement_grants (couple_id, source, expires_at)
  values (v_couple, 'trial', now() + interval '14 days');

  return v_couple;
end $$;

-- p: {couple_id, name?, timezone?, settle_period?, period_anchor?}
create or replace function public.update_couple(p jsonb) returns public.couples
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_row public.couples;
begin
  perform public.require_member((p ->> 'couple_id')::uuid);
  update public.couples set
    name          = case when p ? 'name' then nullif(trim(p ->> 'name'), '') else name end,
    timezone      = coalesce(p ->> 'timezone', timezone),
    settle_period = coalesce(p ->> 'settle_period', settle_period),
    period_anchor = case when p ? 'period_anchor' then (p ->> 'period_anchor')::date else period_anchor end
  where id = (p ->> 'couple_id')::uuid
  returning * into v_row;
  return v_row;
end $$;

-- Edit my member row, or the partner's while they are still a placeholder.
-- p: {member_id, display_name?, avatar_path?, colour?, gender?, gender_label?, share_personal_total?}
create or replace function public.update_member(p jsonb) returns public.members
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_target  public.members;
  v_me      uuid;
  v_row     public.members;
begin
  select * into v_target from public.members where id = (p ->> 'member_id')::uuid;
  v_me := public.require_member(v_target.couple_id);
  if v_target.id <> v_me and v_target.user_id is not null then
    raise exception 'you can only edit your partner before they join' using errcode = 'PT403';
  end if;
  if p ->> 'avatar_path' is not null and split_part(p ->> 'avatar_path', '/', 1) <> v_target.couple_id::text then
    raise exception 'avatar_path must be in this couple''s folder' using errcode = 'PT400';
  end if;
  update public.members set
    display_name         = coalesce(nullif(trim(p ->> 'display_name'), ''), display_name),
    avatar_path          = case when p ? 'avatar_path' then p ->> 'avatar_path' else avatar_path end,
    colour               = coalesce(p ->> 'colour', colour),
    gender               = case when p ? 'gender' then p ->> 'gender' else gender end,
    gender_label         = case when p ? 'gender_label' then p ->> 'gender_label' else gender_label end,
    share_personal_total = case when v_target.id = v_me
                                then coalesce((p ->> 'share_personal_total')::boolean, share_personal_total)
                                else share_personal_total end
  where id = v_target.id
  returning * into v_row;
  return v_row;
end $$;

-- New default split from p.effective_from (today or later; default today).
-- Past expenses keep their shares. p: {couple_id, mode, slot1_bps?,
-- slot1_income_minor?, slot2_income_minor?, effective_from?}
create or replace function public.set_split_rule(p jsonb) returns public.split_rules
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_couple  uuid := (p ->> 'couple_id')::uuid;
  v_today   date;
  v_from    date;
  v_mode    text := p ->> 'mode';
  v_i1      bigint := (p ->> 'slot1_income_minor')::bigint;
  v_i2      bigint := (p ->> 'slot2_income_minor')::bigint;
  v_bps     integer;
  v_row     public.split_rules;
begin
  perform public.require_member(v_couple);
  v_today := public.couple_today(v_couple);
  v_from := coalesce((p ->> 'effective_from')::date, v_today);
  if v_from < v_today then
    raise exception 'a split rule can start today or later, not in the past' using errcode = 'PT400';
  end if;
  v_bps := case v_mode
             when 'equal' then 5000
             when 'tracking_only' then 5000
             when 'custom' then (p ->> 'slot1_bps')::integer
             when 'income' then case when coalesce(v_i1, 0) + coalesce(v_i2, 0) > 0
                                     then round(v_i1 * 10000.0 / (v_i1 + v_i2))::integer end
           end;
  if v_bps is null then
    raise exception 'mode must be equal, income, custom or tracking_only with its values' using errcode = 'PT400';
  end if;
  insert into public.split_rules (couple_id, effective_from, mode, slot1_bps, slot1_income_minor, slot2_income_minor, created_by)
  values (v_couple, v_from, v_mode, v_bps, v_i1, v_i2, auth.uid())
  on conflict (couple_id, effective_from) do update set
    mode = excluded.mode, slot1_bps = excluded.slot1_bps,
    slot1_income_minor = excluded.slot1_income_minor, slot2_income_minor = excluded.slot2_income_minor,
    created_by = excluded.created_by, created_at = now()
  returning * into v_row;
  return v_row;
end $$;

-- Turning it off never reveals expenses that were private: they stay private.
create or replace function public.set_personal_space(p_couple uuid, p_enabled boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_me uuid := public.require_member(p_couple);
begin
  update public.couples set personal_space_enabled = p_enabled
  where id = p_couple and personal_space_enabled <> p_enabled;
  if found then
    insert into public.activity (couple_id, actor_member_id, type, entity_type, entity_id, diff)
    values (p_couple, v_me, 'settings_changed', 'couple', p_couple,
            jsonb_build_object('personal_space_enabled', p_enabled));
  end if;
end $$;

-- Closes the shared space for both partners. Each gets an export first (S35).
-- Data is purged 30 days later by daily_cleanup().
create or replace function public.unlink_couple(p_couple uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_me uuid := public.require_member(p_couple);
begin
  insert into public.activity (couple_id, actor_member_id, type, entity_type, entity_id)
  values (p_couple, v_me, 'partner_left', 'couple', p_couple);
  update public.invites set revoked_at = now()
  where couple_id = p_couple and accepted_at is null and revoked_at is null;
  update public.members set left_at = now() where couple_id = p_couple and left_at is null;
  update public.couples set status = 'unlinked', unlinked_at = now() where id = p_couple;
end $$;

-- ---------------------------------------------------------------- invites ---

-- Returns the link token once (only its hash is stored) and a short code.
create or replace function public.create_invite(p_couple uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_alphabet  constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_token     text;
  v_code      text;
  v_bytes     bytea;
  v_row       public.invites;
  v_try       integer := 0;
begin
  perform public.require_member(p_couple);
  if exists (select 1 from public.members where couple_id = p_couple and slot = 2 and user_id is not null) then
    raise exception 'partner_already_joined' using errcode = 'PT409';
  end if;
  update public.invites set revoked_at = now()
  where couple_id = p_couple and accepted_at is null and revoked_at is null;
  loop
    v_try := v_try + 1;
    v_token := encode(extensions.gen_random_bytes(32), 'hex');
    v_bytes := extensions.gen_random_bytes(6);
    v_code := '';
    for i in 0..5 loop
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
    end loop;
    begin
      insert into public.invites (couple_id, token_hash, code, created_by)
      values (p_couple, extensions.digest(v_token, 'sha256'), v_code, auth.uid())
      returning * into v_row;
      exit;
    exception when unique_violation then
      if v_try >= 5 then raise; end if;
    end;
  end loop;
  return jsonb_build_object('invite_id', v_row.id, 'token', v_token, 'code', v_row.code,
                            'expires_at', v_row.expires_at);
end $$;

create or replace function public.revoke_invite(p_couple uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.require_member(p_couple);
  update public.invites set revoked_at = now()
  where couple_id = p_couple and accepted_at is null and revoked_at is null;
end $$;

-- For the join page (S07) before sign-in. Needs the full 256-bit token,
-- so it cannot be used to guess codes.
create or replace function public.preview_invite(p_token text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
           'inviter_name', m1.display_name, 'inviter_avatar_path', m1.avatar_path,
           'inviter_colour', m1.colour, 'your_name', m2.display_name, 'expires_at', i.expires_at)
  from public.invites i
  join public.couples c on c.id = i.couple_id and c.status = 'active'
  join public.members m1 on m1.couple_id = i.couple_id and m1.slot = 1
  join public.members m2 on m2.couple_id = i.couple_id and m2.slot = 2 and m2.user_id is null
  where i.token_hash = extensions.digest(p_token, 'sha256')
    and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
$$;

-- Joins with the link token or the short code. Returns {ok, reason?,
-- couple_id?} instead of raising, so failed attempts are recorded.
-- p_profile: {display_name?, colour?, gender?, gender_label?}
create or replace function public.accept_invite(p_token text default null, p_code text default null,
                                                p_profile jsonb default '{}')
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid     uuid := auth.uid();
  v_inv     public.invites;
  v_member  uuid;
begin
  if v_uid is null then
    raise exception 'sign in first' using errcode = 'PT401';
  end if;
  if (select count(*) from public.invite_attempts
      where user_id = v_uid and not ok and attempted_at > now() - interval '15 minutes') >= 10 then
    return jsonb_build_object('ok', false, 'reason', 'too_many_attempts');
  end if;
  if public.my_couple_id() is not null then
    return jsonb_build_object('ok', false, 'reason', 'already_in_couple');
  end if;

  select i.* into v_inv
  from public.invites i
  join public.couples c on c.id = i.couple_id and c.status = 'active'
  where i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
    and ((p_token is not null and i.token_hash = extensions.digest(p_token, 'sha256'))
         or (p_code is not null and i.code = upper(trim(p_code))))
  for update of i;

  if v_inv.id is null then
    insert into public.invite_attempts (user_id, ok) values (v_uid, false);
    return jsonb_build_object('ok', false, 'reason', 'invalid_or_expired');
  end if;
  if v_inv.created_by = v_uid then
    return jsonb_build_object('ok', false, 'reason', 'own_invite');
  end if;

  update public.members set
    user_id      = v_uid,
    joined_at    = now(),
    display_name = coalesce(nullif(trim(p_profile ->> 'display_name'), ''), display_name),
    colour       = coalesce(p_profile ->> 'colour', colour),
    gender       = coalesce(p_profile ->> 'gender', gender),
    gender_label = coalesce(p_profile ->> 'gender_label', gender_label)
  where couple_id = v_inv.couple_id and slot = 2 and user_id is null
  returning id into v_member;
  if v_member is null then
    return jsonb_build_object('ok', false, 'reason', 'couple_full');
  end if;

  update public.invites set accepted_by = v_uid, accepted_at = now() where id = v_inv.id;
  insert into public.profiles (id, display_name) values (v_uid, p_profile ->> 'display_name')
  on conflict (id) do nothing;
  insert into public.notification_prefs (user_id) values (v_uid) on conflict do nothing;
  insert into public.invite_attempts (user_id, ok) values (v_uid, true);
  return jsonb_build_object('ok', true, 'couple_id', v_inv.couple_id, 'member_id', v_member);
end $$;

-- ---------------------------------------------------------------- expenses ---

-- Create or update one expense, and its shares, in one transaction.
-- Create: p needs couple_id, client_id, amount_minor. Replaying the same
--   client_id returns the existing row (offline queue, double taps).
-- Update: p needs id and version. A stale version raises PT409 so the app
--   can show "your partner changed this".
-- p: {id?, version?, couple_id, client_id, amount_minor, currency?, fx_rate?,
--     title?, note?, category_id?, spent_on?, spent_at?, paid_by?,
--     scope? ('shared'|'personal'), is_private?, split_kind?, split_params?,
--     receipt_path?, source?}
create or replace function public.save_expense(p jsonb) returns public.expenses
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_couple    public.couples;
  v_me        uuid;
  v_row       public.expenses;
  v_id        uuid := nullif(p ->> 'id', '')::uuid;
  v_amount    bigint := (p ->> 'amount_minor')::bigint;
  v_currency  char(3);
  v_fx        numeric := coalesce((p ->> 'fx_rate')::numeric, 1);
  v_base      bigint;
  v_scope     text := coalesce(p ->> 'scope', 'shared');
  v_private   boolean := coalesce((p ->> 'is_private')::boolean, false);
  v_kind      text;
  v_paid_by   uuid;
  v_category  uuid := nullif(p ->> 'category_id', '')::uuid;
  v_spent_on  date;
  v_params    jsonb := p -> 'split_params';
begin
  select * into v_couple from public.couples where id = (p ->> 'couple_id')::uuid;
  v_me := public.require_member(v_couple.id);

  if v_amount is null or v_amount <= 0 then
    raise exception 'amount_minor must be a positive whole number of paise' using errcode = 'PT400';
  end if;
  if v_scope not in ('shared', 'personal') then
    raise exception 'scope must be shared or personal' using errcode = 'PT400';
  end if;
  v_currency := upper(coalesce(p ->> 'currency', v_couple.base_currency));
  if v_currency = v_couple.base_currency then
    v_fx := 1;
  else
    perform public.require_feature(v_couple.id, 'multi_currency');
  end if;
  v_base := round(v_amount * v_fx);
  if (p ->> 'receipt_path') is not null then
    perform public.require_feature(v_couple.id, 'receipts');
    if split_part(p ->> 'receipt_path', '/', 1) <> v_couple.id::text then
      raise exception 'receipt_path must be in this couple''s folder' using errcode = 'PT400';
    end if;
  end if;
  -- An exact split is typed in the expense's currency; shares are kept in base.
  if p ->> 'split_kind' = 'exact' and v_fx <> 1 and v_params ? 'slot1_owed_minor' then
    v_params := jsonb_set(v_params, '{slot1_owed_minor}',
                          to_jsonb(least(round((v_params ->> 'slot1_owed_minor')::bigint * v_fx)::bigint, v_base)));
  end if;

  v_paid_by := coalesce(nullif(p ->> 'paid_by', '')::uuid, v_me);
  if v_scope = 'personal' then
    v_kind := 'none';
    if v_private and not v_couple.personal_space_enabled then
      raise exception 'personal space is off for this couple' using errcode = 'PT400';
    end if;
    if v_private and v_paid_by <> v_me then
      raise exception 'a private expense must be your own' using errcode = 'PT400';
    end if;
  else
    v_kind := coalesce(p ->> 'split_kind', 'rule');
    if v_kind not in ('rule', 'equal', 'percent', 'exact', 'shares', 'treat', 'on_behalf') then
      raise exception 'unknown split kind %', v_kind using errcode = 'PT400';
    end if;
    v_private := false;
  end if;
  if v_category is null then
    select id into v_category from public.categories
    where couple_id = v_couple.id and template_key = 'other';
  end if;
  v_spent_on := coalesce((p ->> 'spent_on')::date, public.couple_today(v_couple.id));

  if v_id is null then
    if (p ->> 'client_id') is null then
      raise exception 'client_id is required to create an expense' using errcode = 'PT400';
    end if;
    insert into public.expenses (
      couple_id, client_id, amount_minor, currency, fx_rate, amount_base_minor, title, note, category_id,
      spent_on, spent_at, paid_by, scope, owner_member_id, is_private, split_kind, split_params,
      receipt_path, source, created_by, updated_by)
    values (
      v_couple.id, (p ->> 'client_id')::uuid, v_amount, v_currency, v_fx, v_base,
      nullif(trim(p ->> 'title'), ''), nullif(trim(p ->> 'note'), ''), v_category,
      v_spent_on, (p ->> 'spent_at')::timestamptz, v_paid_by, v_scope,
      case when v_scope = 'personal' then v_paid_by end, v_private, v_kind, v_params,
      p ->> 'receipt_path', coalesce(p ->> 'source', 'manual'), auth.uid(), auth.uid())
    on conflict (couple_id, client_id) do nothing
    returning * into v_row;

    if v_row.id is null then                    -- replay: we already have it
      select * into v_row from public.expenses
      where couple_id = v_couple.id and client_id = (p ->> 'client_id')::uuid;
      if v_row.is_private and v_row.owner_member_id <> v_me then
        raise exception 'not found' using errcode = 'PT404';
      end if;
      return v_row;
    end if;
  else
    select * into v_row from public.expenses
    where id = v_id and couple_id = v_couple.id and deleted_at is null
    for update;
    if v_row.id is null or (v_row.is_private and v_row.owner_member_id <> v_me) then
      raise exception 'not found' using errcode = 'PT404';
    end if;
    if v_row.version <> coalesce((p ->> 'version')::integer, -1) then
      raise exception 'stale: this expense changed since you opened it' using errcode = 'PT409';
    end if;
    update public.expenses set
      amount_minor = v_amount, currency = v_currency, fx_rate = v_fx, amount_base_minor = v_base,
      title = nullif(trim(p ->> 'title'), ''), note = nullif(trim(p ->> 'note'), ''),
      category_id = v_category, spent_on = v_spent_on, spent_at = (p ->> 'spent_at')::timestamptz,
      paid_by = v_paid_by, scope = v_scope,
      owner_member_id = case when v_scope = 'personal' then v_paid_by end,
      is_private = v_private, split_kind = v_kind, split_params = v_params,
      receipt_path = case when p ? 'receipt_path' then p ->> 'receipt_path' else receipt_path end,
      version = version + 1, updated_by = auth.uid()
    where id = v_id
    returning * into v_row;
    delete from public.expense_shares where expense_id = v_id;
  end if;

  if v_scope = 'shared' then
    insert into public.expense_shares (expense_id, couple_id, member_id, paid_minor, owed_minor)
    select v_row.id, v_couple.id, s.member_id, s.paid_minor, s.owed_minor
    from public.compute_shares(v_couple.id, v_base, v_paid_by, v_kind, v_params, v_spent_on) s;
  end if;
  return v_row;
end $$;

create or replace function public.delete_expense(p_id uuid) returns public.expenses
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_row  public.expenses;
  v_me   uuid;
begin
  select * into v_row from public.expenses where id = p_id for update;
  v_me := public.require_member(v_row.couple_id);
  if v_row.deleted_at is not null or (v_row.is_private and v_row.owner_member_id <> v_me) then
    raise exception 'not found' using errcode = 'PT404';
  end if;
  update public.expenses set deleted_at = now(), deleted_by = auth.uid(), version = version + 1
  where id = p_id returning * into v_row;
  return v_row;
end $$;

-- Deleted expenses can be restored for 30 days.
create or replace function public.restore_expense(p_id uuid) returns public.expenses
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_row  public.expenses;
  v_me   uuid;
begin
  select * into v_row from public.expenses where id = p_id for update;
  v_me := public.require_member(v_row.couple_id);
  if v_row.deleted_at is null or v_row.deleted_at < now() - interval '30 days'
     or (v_row.is_private and v_row.owner_member_id <> v_me) then
    raise exception 'not found' using errcode = 'PT404';
  end if;
  update public.expenses set deleted_at = null, deleted_by = null, version = version + 1, updated_by = auth.uid()
  where id = p_id returning * into v_row;
  return v_row;
end $$;

-- S13 and S14: the daily log, search and filters, newest first, keyset paged.
-- Runs as the caller, so row level security hides other couples and the
-- partner's private rows. p: {couple_id, q?, from?, to?, category_ids?,
-- paid_by?, scope?, include_deleted?, limit?, cursor?: {spent_on, created_at, id}}
create or replace function public.list_expenses(p jsonb) returns setof public.expenses
language sql stable security invoker set search_path = public, pg_temp as $$
  with q as (
    select nullif(trim(p ->> 'q'), '') as text,
           replace(replace(replace(nullif(trim(p ->> 'q'), ''), '\', '\\'), '%', '\%'), '_', '\_') as pattern,
           case when trim(p ->> 'q') ~ '^[0-9]{1,10}(\.[0-9]{1,2})?$'
                then round(trim(p ->> 'q')::numeric * 100)::bigint end as amount
  )
  select e.*
  from public.expenses e, q
  where e.couple_id = (p ->> 'couple_id')::uuid
    and (coalesce((p ->> 'include_deleted')::boolean, false) or e.deleted_at is null)
    and (p ->> 'from' is null or e.spent_on >= (p ->> 'from')::date)
    and (p ->> 'to' is null or e.spent_on <= (p ->> 'to')::date)
    and (jsonb_typeof(p -> 'category_ids') is distinct from 'array'
         or e.category_id in (select jsonb_array_elements_text(p -> 'category_ids')::uuid))
    and (p ->> 'paid_by' is null or e.paid_by = (p ->> 'paid_by')::uuid)
    and (p ->> 'scope' is null or e.scope = p ->> 'scope')
    and (q.text is null
         or (coalesce(e.title, '') || ' ' || coalesce(e.note, '')) ilike '%' || q.pattern || '%'
         or e.amount_minor = q.amount)
    and (p -> 'cursor' is null
         or (e.spent_on, e.created_at, e.id) < ((p #>> '{cursor,spent_on}')::date,
                                                (p #>> '{cursor,created_at}')::timestamptz,
                                                (p #>> '{cursor,id}')::uuid))
  order by e.spent_on desc, e.created_at desc, e.id desc
  limit least(coalesce((p ->> 'limit')::integer, 50), 200)
$$;

-- ------------------------------------------------------------- settlements ---

-- p: {couple_id, client_id, from_member_id, to_member_id, amount_minor,
--     method, settled_on?, through_date?, upi_ref?, note?}
create or replace function public.record_settlement(p jsonb) returns public.settlements
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_couple  public.couples;
  v_row     public.settlements;
begin
  select * into v_couple from public.couples where id = (p ->> 'couple_id')::uuid;
  perform public.require_member(v_couple.id);
  if (p ->> 'client_id') is null then
    raise exception 'client_id is required' using errcode = 'PT400';
  end if;
  insert into public.settlements (couple_id, client_id, from_member_id, to_member_id, amount_minor, currency,
                                  method, settled_on, through_date, upi_ref, note, created_by)
  values (v_couple.id, (p ->> 'client_id')::uuid, (p ->> 'from_member_id')::uuid, (p ->> 'to_member_id')::uuid,
          (p ->> 'amount_minor')::bigint, v_couple.base_currency, coalesce(p ->> 'method', 'other'),
          coalesce((p ->> 'settled_on')::date, public.couple_today(v_couple.id)),
          (p ->> 'through_date')::date, nullif(trim(p ->> 'upi_ref'), ''), nullif(trim(p ->> 'note'), ''),
          auth.uid())
  on conflict (couple_id, client_id) do nothing
  returning * into v_row;
  if v_row.id is null then
    select * into v_row from public.settlements
    where couple_id = v_couple.id and client_id = (p ->> 'client_id')::uuid;
  end if;
  return v_row;
end $$;

create or replace function public.delete_settlement(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_couple uuid;
begin
  select couple_id into v_couple from public.settlements where id = p_id and deleted_at is null;
  perform public.require_member(v_couple);
  update public.settlements set deleted_at = now(), deleted_by = auth.uid() where id = p_id;
end $$;

-- ----------------------------------------------------------------- budgets ---

-- Sets the overall budget (category_id null, free) or a category budget
-- (premium) from the current month on. p: {couple_id, category_id?,
-- amount_minor, alert_thresholds?}
create or replace function public.set_budget(p jsonb) returns public.budgets
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_couple  uuid := (p ->> 'couple_id')::uuid;
  v_cat     uuid := nullif(p ->> 'category_id', '')::uuid;
  v_month   date;
  v_old     public.budgets;
  v_row     public.budgets;
  v_alerts  smallint[] := coalesce((select array_agg(x::smallint order by x::smallint)
                                    from jsonb_array_elements_text(p -> 'alert_thresholds') x), '{80,90,100}');
begin
  perform public.require_member(v_couple);
  perform public.require_feature(v_couple, case when v_cat is null then 'budget_overall' else 'category_budgets' end);
  v_month := date_trunc('month', public.couple_today(v_couple)::timestamp)::date;

  select * into v_old from public.budgets
  where couple_id = v_couple and category_id is not distinct from v_cat
    and starts_month <= v_month and (ends_month is null or ends_month >= v_month)
  for update;

  if v_old.id is not null and v_old.starts_month = v_month then
    update public.budgets set amount_minor = (p ->> 'amount_minor')::bigint, alert_thresholds = v_alerts
    where id = v_old.id returning * into v_row;
    delete from public.budget_alerts_sent where budget_id = v_row.id and month = v_month;
    return v_row;
  end if;
  if v_old.id is not null then
    update public.budgets set ends_month = (v_month - interval '1 month')::date where id = v_old.id;
  end if;
  insert into public.budgets (couple_id, category_id, amount_minor, starts_month, alert_thresholds, created_by)
  values (v_couple, v_cat, (p ->> 'amount_minor')::bigint, v_month, v_alerts, auth.uid())
  returning * into v_row;
  return v_row;
end $$;

-- Ends a budget after last month (this month has no budget any more).
create or replace function public.clear_budget(p_couple uuid, p_category uuid default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_month date;
begin
  perform public.require_member(p_couple);
  v_month := date_trunc('month', public.couple_today(p_couple)::timestamp)::date;
  delete from public.budgets
  where couple_id = p_couple and category_id is not distinct from p_category and starts_month >= v_month;
  update public.budgets set ends_month = (v_month - interval '1 month')::date
  where couple_id = p_couple and category_id is not distinct from p_category
    and starts_month < v_month and (ends_month is null or ends_month >= v_month);
end $$;

-- ------------------------------------------------------------------- goals ---

-- p: {couple_id, id?, name, icon?, target_minor, target_on?, status?}
create or replace function public.save_goal(p jsonb) returns public.goals
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_couple  public.couples;
  v_row     public.goals;
begin
  select * into v_couple from public.couples where id = (p ->> 'couple_id')::uuid;
  perform public.require_member(v_couple.id);
  perform public.require_feature(v_couple.id, 'goals');
  if (p ->> 'id') is null then
    insert into public.goals (couple_id, name, icon, target_minor, currency, target_on, created_by)
    values (v_couple.id, trim(p ->> 'name'), coalesce(p ->> 'icon', 'target'), (p ->> 'target_minor')::bigint,
            v_couple.base_currency, (p ->> 'target_on')::date, auth.uid())
    returning * into v_row;
  else
    update public.goals set
      name = coalesce(nullif(trim(p ->> 'name'), ''), name), icon = coalesce(p ->> 'icon', icon),
      target_minor = coalesce((p ->> 'target_minor')::bigint, target_minor),
      target_on = case when p ? 'target_on' then (p ->> 'target_on')::date else target_on end,
      status = coalesce(p ->> 'status', status)
    where id = (p ->> 'id')::uuid and couple_id = v_couple.id
    returning * into v_row;
    if v_row.id is null then
      raise exception 'not found' using errcode = 'PT404';
    end if;
  end if;
  return v_row;
end $$;

-- p: {couple_id, goal_id, client_id, member_id?, amount_minor, contributed_on?, note?}
create or replace function public.add_goal_contribution(p jsonb) returns public.goal_contributions
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_couple  uuid := (p ->> 'couple_id')::uuid;
  v_me      uuid;
  v_row     public.goal_contributions;
  v_goal    public.goals;
  v_saved   bigint;
begin
  v_me := public.require_member(v_couple);
  perform public.require_feature(v_couple, 'goals');
  insert into public.goal_contributions (couple_id, goal_id, client_id, member_id, amount_minor, contributed_on, note, created_by)
  values (v_couple, (p ->> 'goal_id')::uuid, (p ->> 'client_id')::uuid, coalesce((p ->> 'member_id')::uuid, v_me),
          (p ->> 'amount_minor')::bigint, coalesce((p ->> 'contributed_on')::date, public.couple_today(v_couple)),
          nullif(trim(p ->> 'note'), ''), auth.uid())
  on conflict (couple_id, client_id) do nothing
  returning * into v_row;
  if v_row.id is null then
    select * into v_row from public.goal_contributions
    where couple_id = v_couple and client_id = (p ->> 'client_id')::uuid;
    return v_row;
  end if;

  select * into v_goal from public.goals where id = v_row.goal_id for update;
  select coalesce(sum(amount_minor), 0) into v_saved
  from public.goal_contributions where goal_id = v_goal.id and deleted_at is null;
  if v_goal.status = 'active' and v_saved >= v_goal.target_minor then
    update public.goals set status = 'reached', reached_at = now() where id = v_goal.id;
    insert into public.activity (couple_id, actor_member_id, type, entity_type, entity_id, diff)
    values (v_couple, v_me, 'goal_reached', 'goal', v_goal.id,
            jsonb_build_object('name', v_goal.name, 'target_minor', v_goal.target_minor));
  end if;
  return v_row;
end $$;

create or replace function public.delete_goal_contribution(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_couple uuid;
begin
  select couple_id into v_couple from public.goal_contributions where id = p_id and deleted_at is null;
  perform public.require_member(v_couple);
  update public.goal_contributions set deleted_at = now() where id = p_id;
end $$;

-- --------------------------------------------------------------- recurring ---

-- The n-th occurrence after the anchor. Monthly and yearly keep the
-- anchor's day and clamp to the month's last day (31 Jan -> 28 Feb -> 31 Mar).
create or replace function public.recurrence_date(p_anchor date, p_freq text, p_n integer) returns date
language sql immutable set search_path = public, pg_temp as $$
  select case p_freq
    when 'weekly' then p_anchor + 7 * p_n
    when 'fortnightly' then p_anchor + 14 * p_n
    else (
      with m as (
        select date_trunc('month', p_anchor::timestamp)
               + make_interval(months => case when p_freq = 'yearly' then 12 * p_n else p_n end) as first_day
      )
      select least(m.first_day::date + (extract(day from p_anchor)::integer - 1),
                   (m.first_day + interval '1 month' - interval '1 day')::date)
      from m)
  end
$$;

-- p: {couple_id, id?, title?, amount_minor, category_id?, paid_by?, scope?,
--     is_private?, split_kind?, split_params?, frequency, anchor_on,
--     end_on?, remind_days_before?, auto_post?}
create or replace function public.save_recurring_rule(p jsonb) returns public.recurring_rules
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_couple   public.couples;
  v_me       uuid;
  v_row      public.recurring_rules;
  v_scope    text := coalesce(p ->> 'scope', 'shared');
  v_private  boolean := coalesce((p ->> 'is_private')::boolean, false) and coalesce(p ->> 'scope', 'shared') = 'personal';
  v_paid_by  uuid;
  v_anchor   date := (p ->> 'anchor_on')::date;
  v_today    date;
  v_index    integer := 0;
  v_cat      uuid := nullif(p ->> 'category_id', '')::uuid;
begin
  select * into v_couple from public.couples where id = (p ->> 'couple_id')::uuid;
  v_me := public.require_member(v_couple.id);
  perform public.require_feature(v_couple.id, 'recurring');
  if v_anchor is null or (p ->> 'frequency') is null then
    raise exception 'frequency and anchor_on are required' using errcode = 'PT400';
  end if;
  if v_private and not v_couple.personal_space_enabled then
    raise exception 'personal space is off for this couple' using errcode = 'PT400';
  end if;
  v_paid_by := coalesce((p ->> 'paid_by')::uuid, v_me);
  if v_private and v_paid_by <> v_me then
    raise exception 'a private rule must be your own' using errcode = 'PT400';
  end if;
  if v_cat is null then
    select id into v_cat from public.categories where couple_id = v_couple.id and template_key = 'other';
  end if;
  v_today := public.couple_today(v_couple.id);
  while public.recurrence_date(v_anchor, p ->> 'frequency', v_index) < v_today loop
    v_index := v_index + 1;                    -- start from the next occurrence, today included
  end loop;

  if (p ->> 'id') is null then
    insert into public.recurring_rules (couple_id, title, amount_minor, currency, category_id, paid_by, scope, is_private,
                                        split_kind, split_params, frequency, anchor_on, next_index, next_due_on,
                                        end_on, remind_days_before, auto_post, created_by)
    values (v_couple.id, nullif(trim(p ->> 'title'), ''), (p ->> 'amount_minor')::bigint, v_couple.base_currency,
            v_cat, v_paid_by, v_scope, v_private,
            case when v_scope = 'personal' then 'none' else coalesce(p ->> 'split_kind', 'rule') end,
            p -> 'split_params', p ->> 'frequency', v_anchor, v_index,
            public.recurrence_date(v_anchor, p ->> 'frequency', v_index),
            (p ->> 'end_on')::date, (p ->> 'remind_days_before')::smallint,
            coalesce((p ->> 'auto_post')::boolean, true), auth.uid())
    returning * into v_row;
  else
    update public.recurring_rules set
      title = nullif(trim(p ->> 'title'), ''), amount_minor = (p ->> 'amount_minor')::bigint,
      category_id = v_cat, paid_by = v_paid_by, scope = v_scope, is_private = v_private,
      split_kind = case when v_scope = 'personal' then 'none' else coalesce(p ->> 'split_kind', 'rule') end,
      split_params = p -> 'split_params', frequency = p ->> 'frequency', anchor_on = v_anchor,
      next_index = v_index, next_due_on = public.recurrence_date(v_anchor, p ->> 'frequency', v_index),
      end_on = (p ->> 'end_on')::date, remind_days_before = (p ->> 'remind_days_before')::smallint,
      auto_post = coalesce((p ->> 'auto_post')::boolean, auto_post)
    where id = (p ->> 'id')::uuid and couple_id = v_couple.id and deleted_at is null
      and (not is_private or paid_by = v_me)
    returning * into v_row;
    if v_row.id is null then
      raise exception 'not found' using errcode = 'PT404';
    end if;
  end if;
  return v_row;
end $$;

create or replace function public.set_recurring_paused(p_id uuid, p_paused boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_rule public.recurring_rules; v_me uuid;
begin
  select * into v_rule from public.recurring_rules where id = p_id and deleted_at is null;
  v_me := public.require_member(v_rule.couple_id);
  if v_rule.is_private and v_rule.paid_by <> v_me then
    raise exception 'not found' using errcode = 'PT404';
  end if;
  update public.recurring_rules set paused_at = case when p_paused then now() end where id = p_id;
end $$;

create or replace function public.delete_recurring_rule(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_rule public.recurring_rules; v_me uuid;
begin
  select * into v_rule from public.recurring_rules where id = p_id and deleted_at is null;
  v_me := public.require_member(v_rule.couple_id);
  if v_rule.is_private and v_rule.paid_by <> v_me then
    raise exception 'not found' using errcode = 'PT404';
  end if;
  update public.recurring_rules set deleted_at = now() where id = p_id;
end $$;

-- -------------------------------------------------------------- categories ---

-- p: {couple_id, id?, name, icon?, colour?, kind?, sort?}
create or replace function public.save_category(p jsonb) returns public.categories
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_row public.categories;
begin
  perform public.require_member((p ->> 'couple_id')::uuid);
  if (p ->> 'id') is null then
    insert into public.categories (couple_id, name, icon, colour, kind, sort)
    values ((p ->> 'couple_id')::uuid, trim(p ->> 'name'), coalesce(p ->> 'icon', 'circle'),
            coalesce(p ->> 'colour', 'gray'), p ->> 'kind', coalesce((p ->> 'sort')::integer, 500))
    returning * into v_row;
  else
    update public.categories set
      name = coalesce(nullif(trim(p ->> 'name'), ''), name), icon = coalesce(p ->> 'icon', icon),
      colour = coalesce(p ->> 'colour', colour), kind = case when p ? 'kind' then p ->> 'kind' else kind end,
      sort = coalesce((p ->> 'sort')::integer, sort)
    where id = (p ->> 'id')::uuid and couple_id = (p ->> 'couple_id')::uuid
    returning * into v_row;
    if v_row.id is null then
      raise exception 'not found' using errcode = 'PT404';
    end if;
  end if;
  return v_row;
end $$;

-- Archived categories keep their expenses; "Other" cannot be archived.
create or replace function public.archive_category(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_cat public.categories;
begin
  select * into v_cat from public.categories where id = p_id;
  perform public.require_member(v_cat.couple_id);
  if v_cat.template_key = 'other' then
    raise exception 'Other cannot be archived' using errcode = 'PT400';
  end if;
  update public.categories set archived_at = now() where id = p_id;
end $$;

-- =============================================================================
-- 6. Reads: balance and insights (run as the caller, under RLS)
-- =============================================================================

-- net_minor > 0: this member is owed money. The two rows always sum to 0.
create view public.member_balances with (security_invoker = true) as
select m.couple_id, m.id as member_id, m.slot,
       coalesce(s.net, 0) + coalesce(t.net, 0) as net_minor
from public.members m
left join (
  select es.member_id, sum(es.paid_minor - es.owed_minor) as net
  from public.expense_shares es
  join public.expenses e on e.id = es.expense_id
  where e.deleted_at is null
  group by es.member_id
) s on s.member_id = m.id
left join (
  select x.member_id, sum(x.amount) as net
  from (select from_member_id as member_id, amount_minor as amount from public.settlements where deleted_at is null
        union all
        select to_member_id, -amount_minor from public.settlements where deleted_at is null) x
  group by x.member_id
) t on t.member_id = m.id;

-- The balance counting expenses up to p_through (all settlements count), for
-- "settle through last period".
create or replace function public.balance_through(p_couple uuid, p_through date)
returns table (member_id uuid, slot smallint, net_minor bigint)
language sql stable security invoker set search_path = public, pg_temp as $$
  select m.id, m.slot,
         (coalesce((select sum(es.paid_minor - es.owed_minor)
                    from public.expense_shares es join public.expenses e on e.id = es.expense_id
                    where es.member_id = m.id and e.deleted_at is null and e.spent_on <= p_through), 0)
        + coalesce((select sum(case when s.from_member_id = m.id then s.amount_minor else -s.amount_minor end)
                    from public.settlements s
                    where s.couple_id = p_couple and s.deleted_at is null
                      and m.id in (s.from_member_id, s.to_member_id)), 0))::bigint
  from public.members m
  where m.couple_id = p_couple
  order by m.slot
$$;

-- The settle period that contains p_on.
create or replace function public.period_bounds(p_couple uuid, p_on date)
returns table (period_start date, period_end date)
language sql stable security invoker set search_path = public, pg_temp as $$
  select case c.settle_period
           when 'monthly' then date_trunc('month', p_on::timestamp)::date
           when 'semi_monthly' then case when extract(day from p_on) <= 15
                                         then date_trunc('month', p_on::timestamp)::date
                                         else date_trunc('month', p_on::timestamp)::date + 15 end
           else c.period_anchor + 14 * floor((p_on - c.period_anchor) / 14.0)::integer
         end,
         case c.settle_period
           when 'monthly' then (date_trunc('month', p_on::timestamp) + interval '1 month - 1 day')::date
           when 'semi_monthly' then case when extract(day from p_on) <= 15
                                         then date_trunc('month', p_on::timestamp)::date + 14
                                         else (date_trunc('month', p_on::timestamp) + interval '1 month - 1 day')::date end
           else c.period_anchor + 14 * floor((p_on - c.period_anchor) / 14.0)::integer + 13
         end
  from public.couples c
  where c.id = p_couple
$$;

-- Rows for insights, with the amount each view counts.
--   us:  shared expenses, full amount
--   me:  my personal expenses + my share of shared ones (what I bore)
--   all: everything I can see, full amount
create or replace function public.insight_rows(p_couple uuid, p_from date, p_to date, p_view text)
returns table (id uuid, spent_on date, category_id uuid, paid_by uuid, scope text, amount_minor bigint)
language sql stable security invoker set search_path = public, pg_temp as $$
  select e.id, e.spent_on, e.category_id, e.paid_by, e.scope,
         case
           when p_view = 'me' and e.scope = 'shared' then
             coalesce((select s.owed_minor from public.expense_shares s
                       where s.expense_id = e.id and s.member_id = public.my_member_id()),
                      case when e.paid_by = public.my_member_id() then e.amount_base_minor else 0 end)
           else e.amount_base_minor
         end
  from public.expenses e
  where e.couple_id = p_couple and e.deleted_at is null
    and e.spent_on between p_from and p_to
    and case p_view
          when 'us' then e.scope = 'shared'
          when 'me' then e.scope = 'shared' or e.owner_member_id = public.my_member_id()
          else true
        end
$$;

-- The partner's monthly personal total (private rows included), only when
-- personal space is on and the partner shares their total.
create or replace function public.partner_personal_total(p_couple uuid, p_from date, p_to date) returns bigint
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_me       uuid := public.require_member(p_couple);
  v_partner  public.members;
begin
  select * into v_partner from public.members where couple_id = p_couple and id <> v_me;
  if not v_partner.share_personal_total
     or not (select personal_space_enabled from public.couples where id = p_couple) then
    return null;
  end if;
  return (select coalesce(sum(amount_base_minor), 0) from public.expenses
          where couple_id = p_couple and owner_member_id = v_partner.id and deleted_at is null
            and spent_on between p_from and p_to);
end $$;

-- S08 and S17. One call returns everything the month screen draws.
create or replace function public.insights_month(p_couple uuid, p_month date, p_view text default 'us') returns jsonb
language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare
  v_start       date := date_trunc('month', p_month::timestamp)::date;
  v_end         date := (date_trunc('month', p_month::timestamp) + interval '1 month - 1 day')::date;
  v_prev_start  date := (date_trunc('month', p_month::timestamp) - interval '1 month')::date;
  v_today       date;
  v_cut         integer;
  v_result      jsonb;
begin
  perform public.require_member(p_couple);
  perform public.require_feature(p_couple, 'monthly_insights');
  if p_view not in ('us', 'me', 'all') then
    raise exception 'view must be us, me or all' using errcode = 'PT400';
  end if;
  v_today := public.couple_today(p_couple);
  v_cut := case when v_today between v_start and v_end then extract(day from v_today)::integer else 31 end;

  with r as (select * from public.insight_rows(p_couple, v_prev_start, v_end, p_view)),
       cur as (select * from r where r.spent_on >= v_start),
       prev as (select * from r where r.spent_on < v_start),
       shared_cur as (
         select e.paid_by, e.amount_base_minor from public.expenses e
         where e.couple_id = p_couple and e.deleted_at is null and e.scope = 'shared'
           and e.spent_on between v_start and v_end)
  select jsonb_build_object(
    'month', v_start,
    'view', p_view,
    'total_minor', coalesce((select sum(amount_minor) from cur), 0),
    'count', (select count(*) from cur where amount_minor > 0),
    'prev_total_minor', coalesce((select sum(amount_minor) from prev), 0),
    'prev_same_day_minor', coalesce((select sum(amount_minor) from prev
                                     where extract(day from spent_on) <= v_cut), 0),
    'by_category', coalesce((
      select jsonb_agg(x order by x.total_minor desc)
      from (select c.id as category_id, c.name, c.icon, c.colour,
                   sum(cur.amount_minor) as total_minor, count(*) as count
            from cur join public.categories c on c.id = cur.category_id
            group by c.id, c.name, c.icon, c.colour
            having sum(cur.amount_minor) > 0) x), '[]'),
    'by_day', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.spent_on, 'total_minor', d.total) order by d.spent_on)
      from (select spent_on, sum(amount_minor) as total from cur group by spent_on) d), '[]'),
    'contribution', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'member_id', m.id, 'slot', m.slot,
               'paid_minor', coalesce(pd.paid, 0),
               'paid_pct', case when tot.total > 0 then round(coalesce(pd.paid, 0) * 100.0 / tot.total, 1) else 0 end,
               'owed_minor', coalesce(ow.owed, 0)) order by m.slot), '[]')
      from public.members m
      cross join (select coalesce(sum(amount_base_minor), 0) as total from shared_cur) tot
      left join (select paid_by, sum(amount_base_minor) as paid from shared_cur group by paid_by) pd
             on pd.paid_by = m.id
      left join (select s.member_id, sum(s.owed_minor) as owed
                 from public.expense_shares s join public.expenses e on e.id = s.expense_id
                 where e.couple_id = p_couple and e.deleted_at is null and e.spent_on between v_start and v_end
                 group by s.member_id) ow on ow.member_id = m.id
      where m.couple_id = p_couple),
    'budget', (
      select jsonb_build_object('budget_id', b.id, 'amount_minor', b.amount_minor,
                                'spent_minor', sc.spent,
                                'pct', round(sc.spent * 100.0 / b.amount_minor, 1))
      from public.budgets b
      cross join (select coalesce(sum(amount_base_minor), 0) as spent from shared_cur) sc
      where b.couple_id = p_couple and b.category_id is null
        and b.starts_month <= v_start and (b.ends_month is null or b.ends_month >= v_start)),
    'partner_personal_total_minor', public.partner_personal_total(p_couple, v_start, v_end)
  ) into v_result;
  return v_result;
end $$;

-- S18 (premium).
create or replace function public.insights_year(p_couple uuid, p_year integer, p_view text default 'us') returns jsonb
language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare
  v_from    date := make_date(p_year, 1, 1);
  v_to      date := make_date(p_year, 12, 31);
  v_result  jsonb;
begin
  perform public.require_member(p_couple);
  perform public.require_feature(p_couple, 'yearly_insights');
  if p_view not in ('us', 'me', 'all') then
    raise exception 'view must be us, me or all' using errcode = 'PT400';
  end if;
  with r as (select * from public.insight_rows(p_couple, v_from, v_to, p_view))
  select jsonb_build_object(
    'year', p_year,
    'view', p_view,
    'total_minor', coalesce((select sum(amount_minor) from r), 0),
    'by_month', (
      select jsonb_agg(jsonb_build_object('month', mo::date, 'total_minor', coalesce(t.total, 0)) order by mo)
      from generate_series(v_from::timestamp, make_date(p_year, 12, 1)::timestamp, interval '1 month') mo
      left join (select date_trunc('month', spent_on::timestamp) as m, sum(amount_minor) as total
                 from r group by 1) t on t.m = mo),
    'by_category', coalesce((
      select jsonb_agg(x order by x.total_minor desc)
      from (select c.id as category_id, c.name, c.icon, c.colour, sum(r.amount_minor) as total_minor
            from r join public.categories c on c.id = r.category_id
            group by c.id, c.name, c.icon, c.colour
            having sum(r.amount_minor) > 0) x), '[]'),
    'contribution', (
      select coalesce(jsonb_agg(jsonb_build_object('member_id', m.id, 'slot', m.slot,
                                                   'paid_minor', coalesce(pd.paid, 0)) order by m.slot), '[]')
      from public.members m
      left join (select e.paid_by, sum(e.amount_base_minor) as paid from public.expenses e
                 where e.couple_id = p_couple and e.deleted_at is null and e.scope = 'shared'
                   and e.spent_on between v_from and v_to group by e.paid_by) pd on pd.paid_by = m.id
      where m.couple_id = p_couple)
  ) into v_result;
  return v_result;
end $$;

-- =============================================================================
-- 7. Activity, budget alerts and notifications (triggers)
-- =============================================================================

create or replace function public.log_expense_activity() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_actor    uuid;
  v_type     text;
  v_diff     jsonb := '{}';
  v_key      text;
  v_visible  uuid := case when new.is_private then new.owner_member_id end;
begin
  select m.id into v_actor from public.members m
  where m.couple_id = new.couple_id and m.user_id = auth.uid() and m.left_at is null;

  if tg_op = 'INSERT' then
    v_type := 'expense_added';
    v_diff := jsonb_build_object('amount_minor', new.amount_minor, 'currency', new.currency, 'title', new.title,
                                 'category_id', new.category_id, 'paid_by', new.paid_by, 'scope', new.scope,
                                 'source', new.source);
  elsif old.deleted_at is null and new.deleted_at is not null then
    v_type := 'expense_deleted';
    v_diff := jsonb_build_object('amount_minor', new.amount_minor, 'title', new.title);
  elsif old.deleted_at is not null and new.deleted_at is null then
    v_type := 'expense_restored';
    v_diff := jsonb_build_object('amount_minor', new.amount_minor, 'title', new.title);
  elsif new.version <> old.version then
    v_type := 'expense_updated';
    foreach v_key in array array['amount_minor', 'currency', 'title', 'note', 'category_id', 'spent_on',
                                 'paid_by', 'scope', 'is_private', 'split_kind'] loop
      if to_jsonb(old) -> v_key is distinct from to_jsonb(new) -> v_key then
        v_diff := v_diff || jsonb_build_object(v_key, jsonb_build_array(to_jsonb(old) -> v_key, to_jsonb(new) -> v_key));
      end if;
    end loop;
    if v_diff = '{}' then
      return null;
    end if;
    if not old.is_private and new.is_private then
      -- The partner saw it before: tell them it left the shared view, nothing more.
      insert into public.activity (couple_id, actor_member_id, type, entity_type, entity_id, diff)
      values (new.couple_id, v_actor, 'expense_updated', 'expense', new.id, '{"moved_to_private": true}');
    end if;
  else
    return null;
  end if;

  insert into public.activity (couple_id, actor_member_id, visible_to_member_id, type, entity_type, entity_id, diff)
  values (new.couple_id, v_actor, v_visible, v_type, 'expense', new.id, v_diff);
  return null;
end $$;

create trigger expenses_activity after insert or update on public.expenses
  for each row execute function public.log_expense_activity();

-- One alert per budget per month per threshold, and one notification for the
-- highest threshold crossed by this change.
create or replace function public.check_budget_alerts() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_month  date := date_trunc('month', new.spent_on::timestamp)::date;
  v_b      public.budgets;
  v_spent  bigint;
  v_t      smallint;
  v_top    smallint;
begin
  if new.scope <> 'shared' or new.deleted_at is not null then
    return null;
  end if;
  for v_b in
    select * from public.budgets b
    where b.couple_id = new.couple_id and (b.category_id is null or b.category_id = new.category_id)
      and b.starts_month <= v_month and (b.ends_month is null or b.ends_month >= v_month)
  loop
    select coalesce(sum(e.amount_base_minor), 0) into v_spent
    from public.expenses e
    where e.couple_id = new.couple_id and e.deleted_at is null and e.scope = 'shared'
      and e.spent_on >= v_month and e.spent_on < (v_month + interval '1 month')
      and (v_b.category_id is null or e.category_id = v_b.category_id);
    v_top := null;
    foreach v_t in array v_b.alert_thresholds loop
      if v_spent * 100 >= v_b.amount_minor * v_t then
        insert into public.budget_alerts_sent (budget_id, month, threshold) values (v_b.id, v_month, v_t)
        on conflict do nothing;
        if found then
          v_top := greatest(coalesce(v_top, 0), v_t);
        end if;
      end if;
    end loop;
    if v_top is not null then
      insert into public.activity (couple_id, type, entity_type, entity_id, diff)
      values (new.couple_id, 'budget_alert', 'budget', v_b.id,
              jsonb_build_object('threshold', v_top, 'spent_minor', v_spent, 'amount_minor', v_b.amount_minor,
                                 'category_id', v_b.category_id, 'month', v_month));
    end if;
  end loop;
  return null;
end $$;

create trigger expenses_budget_alerts after insert or update of amount_base_minor, category_id, spent_on, scope, deleted_at
  on public.expenses for each row execute function public.check_budget_alerts();

create or replace function public.log_settlement_activity() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_actor uuid;
begin
  select m.id into v_actor from public.members m
  where m.couple_id = new.couple_id and m.user_id = auth.uid() and m.left_at is null;
  if tg_op = 'INSERT' then
    insert into public.activity (couple_id, actor_member_id, type, entity_type, entity_id, diff)
    values (new.couple_id, v_actor, 'settlement_added', 'settlement', new.id,
            jsonb_build_object('amount_minor', new.amount_minor, 'from', new.from_member_id,
                               'to', new.to_member_id, 'method', new.method));
  elsif old.deleted_at is null and new.deleted_at is not null then
    insert into public.activity (couple_id, actor_member_id, type, entity_type, entity_id, diff)
    values (new.couple_id, v_actor, 'settlement_deleted', 'settlement', new.id,
            jsonb_build_object('amount_minor', new.amount_minor));
  end if;
  return null;
end $$;

create trigger settlements_activity after insert or update on public.settlements
  for each row execute function public.log_settlement_activity();

create or replace function public.log_split_rule_activity() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.effective_from = date '1970-01-01' then
    return null;                               -- the couple's first rule, set at sign-up
  end if;
  insert into public.activity (couple_id, actor_member_id, type, entity_type, entity_id, diff)
  values (new.couple_id,
          (select m.id from public.members m where m.couple_id = new.couple_id and m.user_id = auth.uid() and m.left_at is null),
          'rule_changed', 'split_rule', new.id,
          jsonb_build_object('mode', new.mode, 'slot1_bps', new.slot1_bps, 'effective_from', new.effective_from));
  return null;
end $$;

create trigger split_rules_activity after insert or update on public.split_rules
  for each row execute function public.log_split_rule_activity();

create or replace function public.log_member_activity() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.user_id is null and new.user_id is not null then
    insert into public.activity (couple_id, actor_member_id, type, entity_type, entity_id, diff)
    values (new.couple_id, new.id, 'partner_joined', 'member', new.id,
            jsonb_build_object('display_name', new.display_name));
  end if;
  return null;
end $$;

create trigger members_activity after update of user_id on public.members
  for each row execute function public.log_member_activity();

-- Every activity row becomes (1) a realtime "something changed" event, with
-- no row data in it, so clients refetch through RLS, and (2) a push request
-- to the app's /api/hooks/activity route. Failures never block the write.
create or replace function public.notify_activity() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_topic   text := case when new.visible_to_member_id is null then 'couple:' || new.couple_id
                         else 'member:' || new.visible_to_member_id end;
  v_url     text;
  v_secret  text;
begin
  begin
    perform realtime.send(
      jsonb_build_object('activity_id', new.id, 'type', new.type,
                         'entity_type', new.entity_type, 'entity_id', new.entity_id),
      'activity', v_topic, true);
  exception when others then
    raise warning 'realtime send failed for activity %: %', new.id, sqlerrm;
  end;
  begin
    select value into v_url from public.app_config where key = 'push_hook_url';
    select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'push_hook_secret';
    if v_url is not null and v_secret is not null then
      perform net.http_post(
        url := v_url,
        body := jsonb_build_object('activity_id', new.id),
        headers := jsonb_build_object('Content-Type', 'application/json', 'X-Hook-Secret', v_secret));
    end if;
  exception when others then
    raise warning 'push hook failed for activity %: %', new.id, sqlerrm;
  end;
  return null;
end $$;

create trigger activity_notify after insert on public.activity
  for each row execute function public.notify_activity();

-- =============================================================================
-- 8. Scheduled jobs (pg_cron calls these; not callable by clients)
-- =============================================================================

-- Posts every due occurrence (catching up after downtime). The client_id is
-- derived from (rule, date), so running twice never posts twice.
create or replace function public.post_due_recurring() returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_r       record;
  v_today   date;
  v_due     date;
  v_index   integer;
  v_exp     uuid;
  v_posted  integer := 0;
begin
  for v_r in
    select rr.*, c.timezone
    from public.recurring_rules rr
    join public.couples c on c.id = rr.couple_id
    where c.status = 'active' and rr.paused_at is null and rr.deleted_at is null
      and rr.next_due_on <= (now() at time zone c.timezone)::date
    for update of rr skip locked
  loop
    if not public.has_feature(v_r.couple_id, 'recurring') then
      continue;                                -- premium lapsed: keep the rule, stop posting
    end if;
    v_today := (now() at time zone v_r.timezone)::date;
    v_due := v_r.next_due_on;
    v_index := v_r.next_index;
    while v_due <= v_today and (v_r.end_on is null or v_due <= v_r.end_on) loop
      if v_r.auto_post then
        v_exp := null;
        insert into public.expenses (couple_id, client_id, amount_minor, currency, fx_rate, amount_base_minor, title,
                                     category_id, spent_on, paid_by, scope, owner_member_id, is_private, split_kind,
                                     split_params, recurring_rule_id, source, created_by, updated_by)
        values (v_r.couple_id, md5(v_r.id::text || ':' || v_due::text)::uuid, v_r.amount_minor, v_r.currency, 1,
                v_r.amount_minor, v_r.title, v_r.category_id, v_due, v_r.paid_by, v_r.scope,
                case when v_r.scope = 'personal' then v_r.paid_by end, v_r.is_private, v_r.split_kind,
                v_r.split_params, v_r.id, 'recurring', v_r.created_by, v_r.created_by)
        on conflict (couple_id, client_id) do nothing
        returning id into v_exp;
        if v_exp is not null then
          if v_r.scope = 'shared' then
            insert into public.expense_shares (expense_id, couple_id, member_id, paid_minor, owed_minor)
            select v_exp, v_r.couple_id, s.member_id, s.paid_minor, s.owed_minor
            from public.compute_shares(v_r.couple_id, v_r.amount_minor, v_r.paid_by, v_r.split_kind, v_r.split_params, v_due) s;
          end if;
          v_posted := v_posted + 1;
        end if;
      else
        insert into public.activity (couple_id, visible_to_member_id, type, entity_type, entity_id, diff)
        values (v_r.couple_id, case when v_r.is_private then v_r.paid_by end, 'bill_due', 'recurring_rule', v_r.id,
                jsonb_build_object('title', v_r.title, 'amount_minor', v_r.amount_minor, 'due_on', v_due));
      end if;
      v_index := v_index + 1;
      v_due := public.recurrence_date(v_r.anchor_on, v_r.frequency, v_index);
    end loop;
    update public.recurring_rules set next_index = v_index, next_due_on = v_due where id = v_r.id;
  end loop;
  return v_posted;
end $$;

create or replace function public.send_bill_reminders() returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_count integer := 0; v_r record;
begin
  for v_r in
    select rr.* from public.recurring_rules rr join public.couples c on c.id = rr.couple_id
    where c.status = 'active' and rr.paused_at is null and rr.deleted_at is null
      and rr.remind_days_before is not null
      and rr.next_due_on - rr.remind_days_before <= (now() at time zone c.timezone)::date
      and rr.next_due_on > (now() at time zone c.timezone)::date
  loop
    insert into public.recurring_reminders_sent (rule_id, due_on) values (v_r.id, v_r.next_due_on)
    on conflict do nothing;
    if found then
      insert into public.activity (couple_id, visible_to_member_id, type, entity_type, entity_id, diff)
      values (v_r.couple_id, case when v_r.is_private then v_r.paid_by end, 'bill_reminder', 'recurring_rule', v_r.id,
              jsonb_build_object('title', v_r.title, 'amount_minor', v_r.amount_minor, 'due_on', v_r.next_due_on));
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end $$;

-- Monday morning: last week's shared spending against the 4 weeks before.
create or replace function public.queue_weekly_summaries() returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_count integer;
begin
  insert into public.activity (couple_id, type, entity_type, entity_id, diff)
  select c.id, 'weekly_summary', 'couple', c.id,
         jsonb_build_object(
           'week_total_minor', coalesce(sum(e.amount_base_minor) filter (
               where e.spent_on >= (now() at time zone c.timezone)::date - 7), 0),
           'usual_week_minor', coalesce(round(sum(e.amount_base_minor) filter (
               where e.spent_on < (now() at time zone c.timezone)::date - 7) / 4.0), 0))
  from public.couples c
  left join public.expenses e on e.couple_id = c.id and e.deleted_at is null and e.scope = 'shared'
       and e.spent_on >= (now() at time zone c.timezone)::date - 35
       and e.spent_on < (now() at time zone c.timezone)::date
  where c.status = 'active'
    and exists (select 1 from public.members m where m.couple_id = c.id and m.slot = 2 and m.user_id is not null)
  group by c.id;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

create or replace function public.daily_cleanup() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.invites set revoked_at = now()
  where accepted_at is null and revoked_at is null and expires_at < now();
  delete from public.expenses where deleted_at < now() - interval '30 days';
  delete from public.couples where status = 'unlinked' and unlinked_at < now() - interval '30 days';
  delete from public.invite_attempts where attempted_at < now() - interval '1 day';
end $$;

-- Called by the account-deletion route (service role) before it deletes the
-- auth user. Closes the couple; auth deletion cascades the rest.
create or replace function public.prepare_account_deletion(p_user uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_couple uuid;
begin
  select m.couple_id into v_couple from public.members m
  where m.user_id = p_user and m.left_at is null;
  if v_couple is not null then
    update public.invites set revoked_at = now()
    where couple_id = v_couple and accepted_at is null and revoked_at is null;
    update public.members set left_at = now() where couple_id = v_couple and left_at is null;
    update public.couples set status = 'unlinked', unlinked_at = now() where id = v_couple and status = 'active';
  end if;
end $$;

-- =============================================================================
-- 9. Privileges
-- =============================================================================

revoke all on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;
revoke select on public.invite_attempts, public.budget_alerts_sent, public.recurring_reminders_sent,
                 public.billing_events, public.app_config from authenticated;
grant insert, update, delete on public.push_subscriptions, public.notification_prefs, public.activity_reads
  to authenticated;

revoke all on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.my_couple_id(), public.my_member_id(), public.couple_features(uuid),
  public.create_couple(jsonb), public.update_couple(jsonb), public.update_member(jsonb),
  public.set_split_rule(jsonb), public.set_personal_space(uuid, boolean), public.unlink_couple(uuid),
  public.create_invite(uuid), public.revoke_invite(uuid), public.accept_invite(text, text, jsonb),
  public.save_expense(jsonb), public.delete_expense(uuid), public.restore_expense(uuid),
  public.list_expenses(jsonb),
  public.record_settlement(jsonb), public.delete_settlement(uuid),
  public.balance_through(uuid, date), public.period_bounds(uuid, date),
  public.insights_month(uuid, date, text), public.insights_year(uuid, integer, text),
  public.set_budget(jsonb), public.clear_budget(uuid, uuid),
  public.save_goal(jsonb), public.add_goal_contribution(jsonb), public.delete_goal_contribution(uuid),
  public.save_recurring_rule(jsonb), public.set_recurring_paused(uuid, boolean), public.delete_recurring_rule(uuid),
  public.save_category(jsonb), public.archive_category(uuid)
to authenticated;
-- Helpers that RLS policies and invoker functions call as the user:
grant execute on function
  public.require_member(uuid), public.couple_today(uuid), public.has_feature(uuid, text),
  public.require_feature(uuid, text), public.couple_plan(uuid), public.insight_rows(uuid, date, date, text),
  public.partner_personal_total(uuid, date, date), public.recurrence_date(date, text, integer),
  public.split_rule_on(uuid, date)
to authenticated;
grant execute on function public.preview_invite(text) to anon, authenticated;
grant execute on function public.prepare_account_deletion(uuid) to service_role;

-- Supabase grants every new table and function to anon and authenticated by
-- default. Turn that off, so a table added in a later migration is closed
-- until someone opens it on purpose.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;

-- =============================================================================
-- 10. Supabase wiring: storage, realtime authorisation, cron
-- =============================================================================

-- Private buckets. Files live under {couple_id}/..., so the folder decides
-- who can see them. Photos are resized on the device before upload.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars',  'avatars',  false, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('receipts', 'receipts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy couple_files_read on storage.objects for select to authenticated
  using (bucket_id in ('avatars', 'receipts')
         and (storage.foldername(name))[1] = (select public.my_couple_id())::text);
create policy couple_files_write on storage.objects for insert to authenticated
  with check ((bucket_id = 'avatars'
               or (bucket_id = 'receipts' and public.has_feature((select public.my_couple_id()), 'receipts')))
              and (storage.foldername(name))[1] = (select public.my_couple_id())::text);
create policy couple_files_update on storage.objects for update to authenticated
  using (bucket_id in ('avatars', 'receipts')
         and (storage.foldername(name))[1] = (select public.my_couple_id())::text)
  with check (bucket_id in ('avatars', 'receipts')
              and (storage.foldername(name))[1] = (select public.my_couple_id())::text);
create policy couple_files_delete on storage.objects for delete to authenticated
  using (bucket_id in ('avatars', 'receipts')
         and (storage.foldername(name))[1] = (select public.my_couple_id())::text);

-- Private broadcast channels: couple:{id} for both partners, member:{id} for one.
create policy couple_channels_read on realtime.messages for select to authenticated
  using (realtime.messages.extension = 'broadcast'
         and realtime.topic() in ('couple:' || (select public.my_couple_id())::text,
                                  'member:' || (select public.my_member_id())::text));

select cron.schedule('post-due-recurring', '*/15 * * * *', 'select public.post_due_recurring()');
select cron.schedule('bill-reminders',     '7 * * * *',    'select public.send_bill_reminders()');
select cron.schedule('weekly-summary',     '30 3 * * 1',   'select public.queue_weekly_summaries()');  -- Mon 09:00 IST
select cron.schedule('daily-cleanup',      '45 21 * * *',  'select public.daily_cleanup()');           -- 03:15 IST
