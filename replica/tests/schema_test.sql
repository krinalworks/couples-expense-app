-- Behaviour tests for schema.sql. Run with tests/run.sh.
-- Two couples (A: a1 + a2, B: b1 + b2) and an outsider (c0) exercise
-- isolation, privacy, money math, idempotency, plans, recurring and unlinking.

\set ON_ERROR_STOP 1
set client_min_messages = warning;

-- ---------------------------------------------------------------- harness ---
create schema test;
create table test.vals (name text primary key, val text);
create table test.results (n serial, label text, ok boolean, detail text);

create function test.uid(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-0000000000' || p)::uuid
$$;
create function test.put(p_name text, p_val text) returns text language sql security definer as $$
  insert into test.vals values (p_name, p_val) on conflict (name) do update set val = excluded.val returning val
$$;
create function test.v(p_name text) returns text language sql stable security definer as $$
  select val from test.vals where name = p_name
$$;
create function test.id(p_name text) returns uuid language sql stable security definer as $$
  select val::uuid from test.vals where name = p_name
$$;
create function test.cat(p_couple text, p_key text) returns uuid language sql stable security definer as $$
  select id from public.categories where couple_id = test.id(p_couple) and template_key = p_key
$$;
-- Become a user (or anon, or back to the superuser) for the next statements.
create function test.as(p_who text) returns void language plpgsql as $$
begin
  execute 'reset role';
  if p_who = 'postgres' then
    perform set_config('request.jwt.claims', '', false);
  elsif p_who in ('anon', 'service_role') then
    perform set_config('request.jwt.claims', json_build_object('role', p_who)::text, false);
    execute format('set role %I', p_who);
  else
    perform set_config('request.jwt.claims',
                       json_build_object('sub', test.uid(p_who), 'role', 'authenticated')::text, false);
    execute 'set role authenticated';
  end if;
end $$;
create function test.ok(p_label text, p_cond boolean, p_detail text default null) returns void
language sql security definer as $$
  insert into test.results (label, ok, detail) values (p_label, coalesce(p_cond, false), p_detail)
$$;
create function test.eq(p_label text, p_got anycompatible, p_want anycompatible) returns void
language sql security definer as $$
  insert into test.results (label, ok, detail)
  values (p_label, p_got is not distinct from p_want,
          case when p_got is distinct from p_want then format('got %s, want %s', p_got, p_want) end)
$$;
-- Runs p_sql as the current role and checks it fails with p_code.
create function test.fails(p_label text, p_sql text, p_code text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
    set constraints all immediate;
    perform test.ok(p_label, false, 'no error raised');
  exception when others then
    perform test.ok(p_label, sqlstate = p_code, format('%s: %s', sqlstate, sqlerrm));
  end;
end $$;
create function test.finish() returns text language plpgsql as $$
declare v_bad integer; v_all integer;
begin
  select count(*) filter (where not ok), count(*) into v_bad, v_all from test.results;
  if v_bad > 0 then
    raise exception '% of % checks failed', v_bad, v_all;
  end if;
  return format('all %s checks passed', v_all);
end $$;
grant usage on schema test to anon, authenticated, service_role;
grant execute on all functions in schema test to anon, authenticated, service_role;
grant select on test.vals to anon, authenticated, service_role;

insert into auth.users (id, email)
select test.uid(u), u || '@example.test' from unnest(array['a1', 'a2', 'b1', 'b2', 'c0']) u;
insert into public.app_config values ('push_hook_url', 'https://app.example.test/api/hooks/activity');
insert into vault.decrypted_secrets values ('push_hook_secret', 'test-secret');

-- ============================================================ 1. onboarding ===
select test.as('a1');
select test.put('ca', public.create_couple(jsonb_build_object(
  'name', 'Riya & Arjun',
  'me', jsonb_build_object('display_name', ' Riya ', 'gender', 'woman', 'colour', 'teal'),
  'partner', jsonb_build_object('display_name', 'Arjun'),
  'split', jsonb_build_object('mode', 'equal')))::text);
select test.eq('1.1 two member rows', (select count(*) from public.members), 2::bigint);
select test.eq('1.2 name trimmed', (select display_name from public.members where slot = 1), 'Riya');
select test.eq('1.3 30 categories copied', (select count(*) from public.categories), 30::bigint);
select test.eq('1.4 first rule covers the past', (select effective_from from public.split_rules), date '1970-01-01');
select test.eq('1.5 14-day trial = premium', public.couple_features(test.id('ca')) ->> 'plan', 'premium');
select test.eq('1.6 personal space off by default',
               (select personal_space_enabled from public.couples), false);
select test.fails('1.7 second couple refused',
  $$select public.create_couple('{"me":{"display_name":"x"}}')$$, 'PT409');
select test.as('c0');
select test.fails('1.8 empty name refused',
  $$select public.create_couple('{"me":{"display_name":"  "}}')$$, 'PT400');
select test.fails('1.9 custom split needs a value',
  $$select public.create_couple('{"me":{"display_name":"C"},"split":{"mode":"custom"}}')$$, 'PT400');

select test.as('postgres');
select test.put('ma1', (select id from public.members where couple_id = test.id('ca') and slot = 1)::text);
select test.put('ma2', (select id from public.members where couple_id = test.id('ca') and slot = 2)::text);

-- =============================================================== 2. invites ===
select test.as('a1');
select test.put('inv_a', public.create_invite(test.id('ca'))::text);
select test.ok('2.1 code is 6 safe characters', (test.v('inv_a')::jsonb ->> 'code') ~ '^[A-HJ-NP-Z2-9]{6}$');
select test.as('anon');
select test.eq('2.2 preview shows inviter',
               public.preview_invite(test.v('inv_a')::jsonb ->> 'token') ->> 'inviter_name', 'Riya');
select test.eq('2.3 wrong token previews nothing', public.preview_invite('nope'), null::jsonb);
select test.fails('2.4 anon cannot read expenses', $$select count(*) from public.expenses$$, '42501');
select test.fails('2.5 anon cannot create a couple',
  $$select public.create_couple('{"me":{"display_name":"x"}}')$$, '42501');
select test.as('a2');
select test.eq('2.6 wrong code rejected',
               public.accept_invite(p_code => 'ZZZZZZ') ->> 'reason', 'invalid_or_expired');
select test.eq('2.7 partner joins with the link',
               public.accept_invite(p_token => test.v('inv_a')::jsonb ->> 'token',
                                    p_profile => '{"display_name":"Arjun K","gender":"man"}') ->> 'ok', 'true');
select test.eq('2.8 partner sees the couple', public.my_couple_id(), test.id('ca'));
select test.eq('2.9 joiner''s chosen name kept', (select display_name from public.members where slot = 2), 'Arjun K');
select test.eq('2.10 partner_joined logged',
               (select count(*) from public.activity where type = 'partner_joined'), 1::bigint);
select test.as('a1');
select test.fails('2.11 no invite once full', $$select public.create_invite(public.my_couple_id())$$, 'PT409');
select test.as('anon');
select test.eq('2.12 used link previews nothing',
               public.preview_invite(test.v('inv_a')::jsonb ->> 'token'), null::jsonb);

-- Couple B: income-based split, partner joins with the short code.
select test.as('b1');
select test.put('cb', public.create_couple(jsonb_build_object(
  'me', jsonb_build_object('display_name', 'Meera'),
  'partner', jsonb_build_object('display_name', 'Kabir'),
  'split', jsonb_build_object('mode', 'income', 'slot1_income_minor', 9000000, 'slot2_income_minor', 6000000)))::text);
select test.eq('2.13 income split 60/40', (select slot1_bps from public.split_rules), 6000);
select test.put('inv_b', public.create_invite(test.id('cb'))::text);
select test.as('b2');
select test.eq('2.14 code works lower-case with spaces',
               public.accept_invite(p_code => ' ' || lower(test.v('inv_b')::jsonb ->> 'code') || ' ') ->> 'ok', 'true');
select test.as('postgres');
select test.put('mb1', (select id from public.members where couple_id = test.id('cb') and slot = 1)::text);
select test.put('mb2', (select id from public.members where couple_id = test.id('cb') and slot = 2)::text);

-- ============================================================ 3. rate limit ===
select test.as('c0');
select public.accept_invite(p_code => 'AAAAAA') from generate_series(1, 10);
select test.eq('3.1 11th guess blocked', public.accept_invite(p_code => 'BBBBBB') ->> 'reason', 'too_many_attempts');
select test.eq('3.2 even with a valid token',
               public.accept_invite(p_token => 'whatever') ->> 'reason', 'too_many_attempts');

-- ================================================== 4. expenses and rounding ===
select test.as('a1');
select test.put('e1', (public.save_expense(jsonb_build_object(
  'couple_id', test.id('ca'), 'client_id', '11111111-1111-1111-1111-111111111111',
  'amount_minor', 10001, 'title', 'Dinner at Toit', 'category_id', test.cat('ca', 'eating_out')))).id::text);
select test.eq('4.1 payer absorbs the odd paisa',
               (select owed_minor from public.expense_shares where expense_id = test.id('e1') and member_id = test.id('ma1')), 5001::bigint);
select test.eq('4.2 partner owes the floor',
               (select owed_minor from public.expense_shares where expense_id = test.id('e1') and member_id = test.id('ma2')), 5000::bigint);
select test.eq('4.3 balance: a1 is owed 50.00',
               (select net_minor from public.member_balances where member_id = test.id('ma1')), 5000::numeric);
select test.eq('4.4 replay returns the same row', (public.save_expense(jsonb_build_object(
  'couple_id', test.id('ca'), 'client_id', '11111111-1111-1111-1111-111111111111', 'amount_minor', 10001))).id, test.id('e1'));
select test.eq('4.5 replay adds nothing', (select count(*) from public.expenses), 1::bigint);
select test.eq('4.6 one expense_added', (select count(*) from public.activity where type = 'expense_added'), 1::bigint);
select test.eq('4.7 default date is today', (select spent_on from public.expenses where id = test.id('e1')),
               public.couple_today(test.id('ca')));
select test.fails('4.8 zero amount refused', format($$select public.save_expense('{"couple_id":"%s","client_id":"%s","amount_minor":0}')$$,
                  test.id('ca'), gen_random_uuid()), 'PT400');
select test.fails('4.9 create needs client_id', format($$select public.save_expense('{"couple_id":"%s","amount_minor":5}')$$,
                  test.id('ca')), 'PT400');

select test.as('a2');
select test.eq('4.10 partner edits: version 2', (public.save_expense(jsonb_build_object(
  'id', test.id('e1'), 'version', 1, 'couple_id', test.id('ca'), 'amount_minor', 20000, 'title', 'Dinner at Toit',
  'category_id', test.cat('ca', 'eating_out'), 'paid_by', test.id('ma1')))).version, 2);
select test.as('a1');
select test.fails('4.11 stale edit refused', format($$select public.save_expense('{"id":"%s","version":1,"couple_id":"%s","amount_minor":1}')$$,
                  test.id('e1'), test.id('ca')), 'PT409');
select test.eq('4.12 edit diff in activity',
               (select diff -> 'amount_minor' from public.activity where type = 'expense_updated'), '[10001, 20000]'::jsonb);
select test.eq('4.13 shares recomputed on edit',
               (select sum(owed_minor) from public.expense_shares where expense_id = test.id('e1')), 20000::numeric);

-- ============================================================= 5. isolation ===
select test.as('b1');
select test.eq('5.1 B sees none of A''s expenses', (select count(*) from public.expenses where couple_id = test.id('ca')), 0::bigint);
select test.eq('5.2 B sees none of A''s shares', (select count(*) from public.expense_shares where couple_id = test.id('ca')), 0::bigint);
select test.eq('5.3 B sees only its members', (select count(*) from public.members), 2::bigint);
select test.eq('5.4 B sees only its profiles', (select count(*) from public.profiles), 2::bigint);
select test.eq('5.5 B sees only its categories', (select count(*) from public.categories where couple_id <> test.id('cb')), 0::bigint);
select test.eq('5.6 B sees none of A''s activity', (select count(*) from public.activity where couple_id = test.id('ca')), 0::bigint);
select test.eq('5.7 B sees only its balances', (select count(*) from public.member_balances), 2::bigint);
select test.eq('5.8 list_expenses on A returns nothing',
               (select count(*) from public.list_expenses(jsonb_build_object('couple_id', test.id('ca')))), 0::bigint);
select test.fails('5.9 B cannot add to A',
  format($$select public.save_expense('{"couple_id":"%s","client_id":"%s","amount_minor":100}')$$, test.id('ca'), gen_random_uuid()), 'PT403');
select test.fails('5.10 B cannot edit A''s expense',
  format($$select public.save_expense('{"id":"%s","version":2,"couple_id":"%s","amount_minor":1}')$$, test.id('e1'), test.id('ca')), 'PT403');
select test.fails('5.11 B cannot delete A''s expense', format($$select public.delete_expense('%s')$$, test.id('e1')), 'PT403');
select test.fails('5.12 B cannot read A''s insights',
  format($$select public.insights_month('%s', current_date)$$, test.id('ca')), 'PT403');
select test.fails('5.13 B cannot settle in A',
  format($$select public.record_settlement('{"couple_id":"%s","client_id":"%s","from_member_id":"%s","to_member_id":"%s","amount_minor":1,"method":"cash"}')$$,
         test.id('ca'), gen_random_uuid(), test.id('ma1'), test.id('ma2')), 'PT403');
select test.fails('5.14 payer from another couple refused',
  format($$select public.save_expense('{"couple_id":"%s","client_id":"%s","amount_minor":100,"paid_by":"%s"}')$$,
         test.id('cb'), gen_random_uuid(), test.id('ma1')), '23503');
select test.fails('5.15 category from another couple refused',
  format($$select public.save_expense('{"couple_id":"%s","client_id":"%s","amount_minor":100,"category_id":"%s"}')$$,
         test.id('cb'), gen_random_uuid(), test.cat('ca', 'rent')), '23503');
select test.fails('5.16 no direct insert', format($$insert into public.expenses (couple_id, client_id, amount_minor, currency, amount_base_minor, category_id, spent_on, paid_by, scope, split_kind)
  values ('%s', gen_random_uuid(), 1, 'INR', 1, '%s', current_date, '%s', 'shared', 'rule')$$, test.id('cb'), test.cat('cb', 'rent'), test.id('mb1')), '42501');
select test.fails('5.17 no direct update', $$update public.expenses set amount_minor = 1$$, '42501');
select test.fails('5.18 no direct delete', $$delete from public.expense_shares$$, '42501');
select test.fails('5.19 cannot rename A''s partner',
  format($$select public.update_member('{"member_id":"%s","display_name":"x"}')$$, test.id('ma2')), 'PT403');
select test.fails('5.20 cannot read invite attempts', $$select count(*) from public.invite_attempts$$, '42501');
select test.fails('5.21 cannot read billing events', $$select count(*) from public.billing_events$$, '42501');
select set_config('realtime.topic', 'couple:' || test.v('ca'), false);
select test.eq('5.22 B cannot listen on A''s channel', (select count(*) from realtime.messages), 0::bigint);
select set_config('realtime.topic', 'couple:' || test.v('cb'), false);
select test.ok('5.23 B can listen on its own channel', (select count(*) from realtime.messages) > 0);
select test.fails('5.24 B cannot upload into A''s folder',
  format($$insert into storage.objects (bucket_id, name) values ('avatars', '%s/members/x.webp')$$, test.id('ca')), '42501');
insert into storage.objects (bucket_id, name) values ('avatars', test.v('cb') || '/members/' || test.v('mb1') || '.webp');
select test.eq('5.25 B uploads into its own folder', (select count(*) from storage.objects), 1::bigint);
select test.fails('5.26 avatar path must be own folder',
  format($$select public.update_member('{"member_id":"%s","avatar_path":"%s/x.webp"}')$$, test.id('mb1'), test.id('ca')), 'PT400');
select test.as('a1');
select test.eq('5.27 A cannot see B''s file', (select count(*) from storage.objects), 0::bigint);
update storage.objects set name = 'stolen.webp';
delete from storage.objects;
select test.as('postgres');
select test.eq('5.28 A cannot rename or delete B''s file', (select name from storage.objects),
               test.v('cb') || '/members/' || test.v('mb1') || '.webp');
select test.as('a1');

-- ========================================================= 6. private space ===
select test.fails('6.1 private refused while space is off',
  format($$select public.save_expense('{"couple_id":"%s","client_id":"%s","amount_minor":5000,"scope":"personal","is_private":true}')$$,
         test.id('ca'), gen_random_uuid()), 'PT400');
select public.set_personal_space(test.id('ca'), true);
select test.put('ep', (public.save_expense(jsonb_build_object(
  'couple_id', test.id('ca'), 'client_id', gen_random_uuid(), 'amount_minor', 500000, 'title', 'Gift for Arjun',
  'scope', 'personal', 'is_private', true, 'category_id', test.cat('ca', 'gifts')))).id::text);
select test.eq('6.2 owner sees it', (select count(*) from public.expenses where id = test.id('ep')), 1::bigint);
select test.eq('6.3 no shares on personal', (select count(*) from public.expense_shares where expense_id = test.id('ep')), 0::bigint);
select test.fails('6.4 private must be your own',
  format($$select public.save_expense('{"couple_id":"%s","client_id":"%s","amount_minor":5,"scope":"personal","is_private":true,"paid_by":"%s"}')$$,
         test.id('ca'), gen_random_uuid(), test.id('ma2')), 'PT400');
select test.as('a2');
select test.eq('6.5 partner cannot see it', (select count(*) from public.expenses where id = test.id('ep')), 0::bigint);
select test.eq('6.6 search does not find it',
               (select count(*) from public.list_expenses(jsonb_build_object('couple_id', test.id('ca'), 'q', 'gift'))), 0::bigint);
select test.eq('6.7 no activity about it', (select count(*) from public.activity where entity_id = test.id('ep')), 0::bigint);
select test.fails('6.8 partner cannot delete it', format($$select public.delete_expense('%s')$$, test.id('ep')), 'PT404');
select test.fails('6.9 partner cannot edit it',
  format($$select public.save_expense('{"id":"%s","version":1,"couple_id":"%s","amount_minor":1}')$$, test.id('ep'), test.id('ca')), 'PT404');
select test.eq('6.10 not in partner''s "all" insights',
               (public.insights_month(test.id('ca'), current_date, 'all') ->> 'total_minor')::bigint, 20000::bigint);
select test.eq('6.11 partner sees the monthly total only',
               (public.insights_month(test.id('ca'), current_date, 'us') ->> 'partner_personal_total_minor')::bigint, 500000::bigint);
select set_config('realtime.topic', 'member:' || test.v('ma1'), false);
select test.eq('6.12 partner cannot listen on owner''s channel', (select count(*) from realtime.messages), 0::bigint);
select test.as('a1');
select test.ok('6.13 owner hears it on their channel', (select count(*) from realtime.messages) > 0);
select test.eq('6.14 owner sees its activity', (select count(*) from public.activity where entity_id = test.id('ep')), 1::bigint);
select public.update_member(jsonb_build_object('member_id', test.id('ma1'), 'share_personal_total', false));
select public.set_personal_space(test.id('ca'), false);
select test.as('a2');
select test.eq('6.15 total hidden when owner opts out',
               public.insights_month(test.id('ca'), current_date, 'us') -> 'partner_personal_total_minor', 'null'::jsonb);
select test.eq('6.16 turning the space off reveals nothing', (select count(*) from public.expenses where id = test.id('ep')), 0::bigint);
select test.as('a1');
select public.set_personal_space(test.id('ca'), true);

-- =========================================================== 7. settlements ===
select test.as('a2');
select test.put('s1', (public.record_settlement(jsonb_build_object(
  'couple_id', test.id('ca'), 'client_id', '22222222-2222-2222-2222-222222222222',
  'from_member_id', test.id('ma2'), 'to_member_id', test.id('ma1'), 'amount_minor', 10000, 'method', 'upi'))).id::text);
select public.record_settlement(jsonb_build_object(
  'couple_id', test.id('ca'), 'client_id', '22222222-2222-2222-2222-222222222222',
  'from_member_id', test.id('ma2'), 'to_member_id', test.id('ma1'), 'amount_minor', 10000, 'method', 'upi'));
select test.eq('7.1 replayed settlement stored once', (select count(*) from public.settlements), 1::bigint);
select test.eq('7.2 settled up: a1 net 0', (select net_minor from public.member_balances where member_id = test.id('ma1')), 0::numeric);
select test.eq('7.3 settled up: a2 net 0', (select net_minor from public.member_balances where member_id = test.id('ma2')), 0::numeric);
select test.fails('7.4 cannot pay yourself',
  format($$select public.record_settlement('{"couple_id":"%s","client_id":"%s","from_member_id":"%s","to_member_id":"%s","amount_minor":1,"method":"cash"}')$$,
         test.id('ca'), gen_random_uuid(), test.id('ma1'), test.id('ma1')), '23514');
select public.delete_settlement(test.id('s1'));
select test.eq('7.5 deleting a settlement restores the debt',
               (select net_minor from public.member_balances where member_id = test.id('ma2')), -10000::numeric);
select test.eq('7.6 balance_through today matches', (select net_minor from public.balance_through(test.id('ca'), current_date) where slot = 2), -10000::bigint);

-- ============================================================ 8. split math ===
select test.as('a1');
select test.fails('8.1 rule cannot start in the past',
  format($$select public.set_split_rule('{"couple_id":"%s","mode":"equal","effective_from":"%s"}')$$,
         test.id('ca'), current_date - 1), 'PT400');
select public.set_split_rule(jsonb_build_object('couple_id', test.id('ca'), 'mode', 'custom', 'slot1_bps', 7000));
select test.eq('8.2 rule_changed logged', (select count(*) from public.activity where type = 'rule_changed'), 1::bigint);

-- helper: owed by slot 1 for a fresh expense
select test.as('postgres');
create function test.owed1(p_amount bigint, p_payer text, p_kind text, p_params jsonb default null, p_on date default null)
returns bigint language plpgsql as $$
declare v_id uuid;
begin
  v_id := (public.save_expense(jsonb_build_object(
    'couple_id', test.id('ca'), 'client_id', gen_random_uuid(), 'amount_minor', p_amount, 'paid_by', test.id(p_payer),
    'split_kind', p_kind, 'split_params', p_params, 'spent_on', coalesce(p_on, current_date)))).id;
  return (select owed_minor from public.expense_shares where expense_id = v_id and member_id = test.id('ma1'));
end $$;
grant execute on function test.owed1 to authenticated;
select test.as('a1');

select test.eq('8.3 new rule 70/30 applies today', test.owed1(1000, 'ma2', 'rule'), 700::bigint);
select test.eq('8.4 backdated expense uses the old 50/50', test.owed1(1000, 'ma2', 'rule', null, current_date - 40), 500::bigint);
select test.eq('8.5 old expense not rewritten',
               (select owed_minor from public.expense_shares where expense_id = test.id('e1') and member_id = test.id('ma1')), 10000::bigint);
select test.eq('8.6 percent: payer takes the odd paisa', test.owed1(100, 'ma2', 'percent', '{"slot1_bps":3333}'), 33::bigint);
select test.eq('8.7 shares 1:2, payer slot 1 rounds up', test.owed1(1000, 'ma1', 'shares', '{"slot1_shares":1,"slot2_shares":2}'), 334::bigint);
select test.eq('8.8 exact', test.owed1(1000, 'ma2', 'exact', '{"slot1_owed_minor":250}'), 250::bigint);
select test.eq('8.9 treat: payer bears it all', test.owed1(1000, 'ma1', 'treat'), 1000::bigint);
select test.eq('8.10 on behalf: partner owes it all', test.owed1(1000, 'ma1', 'on_behalf'), 0::bigint);
select test.eq('8.11 equal ignores the rule', test.owed1(999, 'ma2', 'equal'), 499::bigint);
select test.fails('8.12 percent over 100% refused', $$select test.owed1(100, 'ma1', 'percent', '{"slot1_bps":10001}')$$, 'PT400');
select test.fails('8.13 exact over the amount refused', $$select test.owed1(100, 'ma1', 'exact', '{"slot1_owed_minor":101}')$$, 'PT400');
select test.fails('8.14 zero shares refused', $$select test.owed1(100, 'ma1', 'shares', '{"slot1_shares":0,"slot2_shares":0}')$$, 'PT400');
select test.fails('8.15 unknown split refused', $$select test.owed1(100, 'ma1', 'thirds')$$, 'PT400');

-- foreign currency (premium; A is on its trial)
select test.put('eusd', (public.save_expense(jsonb_build_object(
  'couple_id', test.id('ca'), 'client_id', gen_random_uuid(), 'amount_minor', 1000, 'currency', 'usd', 'fx_rate', 84.5,
  'split_kind', 'exact', 'split_params', '{"slot1_owed_minor":400}'::jsonb))).id::text);
select test.eq('8.16 USD 10.00 at 84.5 = ₹845.00', (select amount_base_minor from public.expenses where id = test.id('eusd')), 84500::bigint);
select test.eq('8.17 exact USD share converted',
               (select owed_minor from public.expense_shares where expense_id = test.id('eusd') and member_id = test.id('ma1')), 33800::bigint);

-- tracking-only couple keeps no balance
select test.as('c0');
select test.put('cc', public.create_couple('{"me":{"display_name":"Solo"},"split":{"mode":"tracking_only"}}')::text);
select public.save_expense(jsonb_build_object('couple_id', test.id('cc'), 'client_id', gen_random_uuid(), 'amount_minor', 1234));
select test.eq('8.18 tracking-only: no shares', (select count(*) from public.expense_shares), 0::bigint);
select test.eq('8.19 tracking-only: zero balance', (select sum(net_minor) filter (where net_minor <> 0) from public.member_balances), null::numeric);

-- ======================================================= 9. budgets, alerts ===
select test.as('b1');
select public.set_budget(jsonb_build_object('couple_id', test.id('cb'), 'amount_minor', 100000));
select public.save_expense(jsonb_build_object('couple_id', test.id('cb'), 'client_id', gen_random_uuid(), 'amount_minor', 79000));
select test.eq('9.1 79% no alert', (select count(*) from public.activity where type = 'budget_alert'), 0::bigint);
select public.save_expense(jsonb_build_object('couple_id', test.id('cb'), 'client_id', gen_random_uuid(), 'amount_minor', 1000));
select test.eq('9.2 80% alert', (select (diff ->> 'threshold')::int from public.activity where type = 'budget_alert'), 80);
select public.save_expense(jsonb_build_object('couple_id', test.id('cb'), 'client_id', gen_random_uuid(), 'amount_minor', 25000));
select test.eq('9.3 jump past 90 and 100: one alert, the higher',
               (select array_agg((diff ->> 'threshold')::int order by id) from public.activity where type = 'budget_alert'), array[80, 100]);
select test.eq('9.4 two alerts in total', (select count(*) from public.activity where type = 'budget_alert'), 2::bigint);
select test.eq('9.5 insights budget pct', (public.insights_month(test.id('cb'), current_date) -> 'budget' ->> 'pct')::numeric, 105.0);
select public.set_budget(jsonb_build_object('couple_id', test.id('cb'), 'amount_minor', 200000));
select test.eq('9.6 same-month change edits the row', (select count(*) from public.budgets), 1::bigint);
select public.save_expense(jsonb_build_object('couple_id', test.id('cb'), 'client_id', gen_random_uuid(), 'amount_minor', 100));
select test.eq('9.7 new amount re-arms alerts (52.6%: none)', (select count(*) from public.activity where type = 'budget_alert'), 2::bigint);
select test.put('bcat', (public.set_budget(jsonb_build_object('couple_id', test.id('cb'), 'category_id', test.cat('cb', 'groceries'),
                                                               'amount_minor', 5000, 'alert_thresholds', '[100]'::jsonb))).id::text);
select test.eq('9.8 category budget (premium trial)', (select count(*) from public.budgets), 2::bigint);
select public.save_expense(jsonb_build_object('couple_id', test.id('cb'), 'client_id', gen_random_uuid(), 'amount_minor', 6000,
                                              'category_id', test.cat('cb', 'groceries')));
select test.eq('9.9 category alert at 100%',
               (select count(*) from public.activity where type = 'budget_alert' and entity_id = test.id('bcat')), 1::bigint);
select test.as('postgres');
select test.fails('9.10 overlapping budgets refused',
  format($$insert into public.budgets (couple_id, amount_minor, starts_month) values ('%s', 1, date_trunc('month', current_date) - interval '1 month')$$,
         test.id('cb')), '23P01');
-- a recurring rule for later, while B is still premium
select test.as('b1');
select test.put('rb', (public.save_recurring_rule(jsonb_build_object('couple_id', test.id('cb'), 'title', 'Maid', 'amount_minor', 600000,
                                                                       'frequency', 'monthly', 'anchor_on', current_date + 5))).id::text);

-- ========================================================= 10. plan gating ===
select test.as('postgres');
update public.entitlement_grants set starts_at = now() - interval '15 days', expires_at = now() - interval '1 day'
where couple_id = test.id('cb');
select test.as('b1');
select test.eq('10.1 trial over: free', public.couple_features(test.id('cb')) ->> 'plan', 'free');
select test.fails('10.2 category budget needs premium',
  format($$select public.set_budget('{"couple_id":"%s","category_id":"%s","amount_minor":1}')$$, test.id('cb'), test.cat('cb', 'rent')), 'PT402');
select test.fails('10.3 goals need premium',
  format($$select public.save_goal('{"couple_id":"%s","name":"Car","target_minor":100}')$$, test.id('cb')), 'PT402');
select test.fails('10.4 other currencies need premium',
  format($$select public.save_expense('{"couple_id":"%s","client_id":"%s","amount_minor":100,"currency":"USD","fx_rate":84}')$$,
         test.id('cb'), gen_random_uuid()), 'PT402');
select test.fails('10.5 yearly insights need premium', format($$select public.insights_year('%s', 2026)$$, test.id('cb')), 'PT402');
select test.fails('10.6 recurring needs premium',
  format($$select public.save_recurring_rule('{"couple_id":"%s","amount_minor":1,"frequency":"weekly","anchor_on":"2026-12-01"}')$$, test.id('cb')), 'PT402');
select test.fails('10.7 receipt upload needs premium',
  format($$insert into storage.objects (bucket_id, name) values ('receipts', '%s/r.jpg')$$, test.id('cb')), '42501');
select test.ok('10.8 monthly insights stay free', public.insights_month(test.id('cb'), current_date) is not null);
select test.ok('10.9 overall budget stays free',
               (public.set_budget(jsonb_build_object('couple_id', test.id('cb'), 'amount_minor', 300000))).id is not null);
select test.as('postgres');
insert into public.subscriptions (couple_id, provider, provider_subscription_id, plan_code, status, current_period_end, purchased_by)
values (test.id('cb'), 'razorpay', 'sub_test_1', 'premium_monthly', 'active', now() + interval '30 days', test.uid('b2'));
select test.as('b1');
select test.eq('10.10 partner''s subscription covers both', public.couple_features(test.id('cb')) ->> 'plan', 'premium');
select test.as('postgres');
update public.subscriptions set status = 'halted' where provider_subscription_id = 'sub_test_1';
select test.as('b1');
select test.eq('10.11 halted payment: back to free', public.couple_features(test.id('cb')) ->> 'plan', 'free');

-- ================================================================ 11. goals ===
select test.as('a1');
select test.put('g1', (public.save_goal(jsonb_build_object('couple_id', test.id('ca'), 'name', 'Goa trip', 'target_minor', 5000000))).id::text);
select public.add_goal_contribution(jsonb_build_object('couple_id', test.id('ca'), 'goal_id', test.id('g1'),
                                    'client_id', '33333333-3333-3333-3333-333333333333', 'amount_minor', 3000000));
select public.add_goal_contribution(jsonb_build_object('couple_id', test.id('ca'), 'goal_id', test.id('g1'),
                                    'client_id', '33333333-3333-3333-3333-333333333333', 'amount_minor', 3000000));
select test.eq('11.1 contribution replay stored once', (select count(*) from public.goal_contributions), 1::bigint);
select test.as('a2');
select public.add_goal_contribution(jsonb_build_object('couple_id', test.id('ca'), 'goal_id', test.id('g1'),
                                    'client_id', gen_random_uuid(), 'amount_minor', 2000000));
select test.eq('11.2 goal reached', (select status from public.goals where id = test.id('g1')), 'reached');
select test.eq('11.3 goal_reached logged once', (select count(*) from public.activity where type = 'goal_reached'), 1::bigint);
select test.eq('11.4 split by partner', (select array_agg(amount_minor order by amount_minor) from public.goal_contributions), array[2000000, 3000000]::bigint[]);

-- ============================================================ 12. recurring ===
select test.as('postgres');
select test.eq('12.1 31 Jan + 1 month = 28 Feb', public.recurrence_date('2026-01-31', 'monthly', 1), date '2026-02-28');
select test.eq('12.2 31 Jan + 2 months = 31 Mar', public.recurrence_date('2026-01-31', 'monthly', 2), date '2026-03-31');
select test.eq('12.3 29 Feb + 1 year = 28 Feb', public.recurrence_date('2024-02-29', 'yearly', 1), date '2025-02-28');
select test.eq('12.4 29 Feb + 4 years = 29 Feb', public.recurrence_date('2024-02-29', 'yearly', 4), date '2028-02-29');
select test.eq('12.5 fortnightly', public.recurrence_date('2026-12-01', 'fortnightly', 3), date '2026-12-01' + 42);
select test.as('a1');
select test.put('rent', (public.save_recurring_rule(jsonb_build_object('couple_id', test.id('ca'), 'title', 'Rent',
  'amount_minor', 2500000, 'category_id', test.cat('ca', 'rent'), 'frequency', 'monthly',
  'anchor_on', (current_date - interval '2 months')::date))).id::text);
select test.eq('12.6 next due is the next occurrence', (select next_due_on from public.recurring_rules where id = test.id('rent')),
               public.recurrence_date((current_date - interval '2 months')::date, 'monthly', 2));
select test.put('rpriv', (public.save_recurring_rule(jsonb_build_object('couple_id', test.id('ca'), 'title', 'Gym',
  'amount_minor', 150000, 'scope', 'personal', 'is_private', true, 'frequency', 'monthly',
  'anchor_on', (current_date - interval '1 month')::date))).id::text);
select test.put('rbill', (public.save_recurring_rule(jsonb_build_object('couple_id', test.id('ca'), 'title', 'Electricity',
  'amount_minor', 300000, 'frequency', 'monthly', 'anchor_on', current_date + 2, 'remind_days_before', 3, 'auto_post', false))).id::text);
select test.as('a2');
select test.eq('12.7 partner cannot see a private rule', (select count(*) from public.recurring_rules where id = test.id('rpriv')), 0::bigint);
select test.fails('12.8 partner cannot pause it', format($$select public.set_recurring_paused('%s', true)$$, test.id('rpriv')), 'PT404');

select test.as('postgres');
-- pretend the job was down: wind the rules back to their first occurrence
update public.recurring_rules set next_index = 0, next_due_on = anchor_on where id in (test.id('rent'), test.id('rpriv'), test.id('rb'));
update public.recurring_rules set next_index = 0, next_due_on = current_date - 1 where id = test.id('rb');
select test.eq('12.9 catch-up posts every missed month (3 rent + 2 gym)', public.post_due_recurring(), 5);
select test.eq('12.10 running again posts nothing', public.post_due_recurring(), 0);
select test.eq('12.11 rent posted on its dates',
               (select array_agg(spent_on order by spent_on) from public.expenses where recurring_rule_id = test.id('rent')),
               (select array_agg(public.recurrence_date((current_date - interval '2 months')::date, 'monthly', n) order by n) from generate_series(0, 2) n));
select test.ok('12.12 rule moved past today', (select next_due_on from public.recurring_rules where id = test.id('rent')) > current_date);
select test.eq('12.13 lapsed premium: B''s rule not posted', (select count(*) from public.expenses where recurring_rule_id = test.id('rb')), 0::bigint);
select test.eq('12.14 bill reminder sent', public.send_bill_reminders(), 1);
select test.eq('12.15 reminder sent once', public.send_bill_reminders(), 0);
select test.as('a2');
select test.eq('12.16 private recurring stays private',
               (select count(*) from public.expenses where recurring_rule_id = test.id('rpriv')), 0::bigint);
select test.eq('12.17 partner sees the rent', (select count(*) from public.expenses where recurring_rule_id = test.id('rent')), 3::bigint);

-- ===================================================== 13. delete, restore ===
select test.as('a2');
select public.delete_expense(test.id('e1'));
select test.eq('13.1 deleted drops from the list',
               (select count(*) from public.list_expenses(jsonb_build_object('couple_id', test.id('ca'), 'q', 'toit'))), 0::bigint);
select test.eq('13.2 still in the bin',
               (select count(*) from public.list_expenses(jsonb_build_object('couple_id', test.id('ca'), 'q', 'toit', 'include_deleted', true))), 1::bigint);
select test.fails('13.3 cannot delete twice', format($$select public.delete_expense('%s')$$, test.id('e1')), 'PT404');
select test.as('a1');
select test.eq('13.4 restore', (public.restore_expense(test.id('e1'))).deleted_at, null::timestamptz);
select test.eq('13.5 activity: deleted and restored',
               (select array_agg(type order by id) from public.activity where entity_id = test.id('e1') and type in ('expense_deleted', 'expense_restored')),
               array['expense_deleted', 'expense_restored']);
select test.as('postgres');
update public.expenses set deleted_at = now() - interval '31 days' where id = test.id('e1');
select test.as('a1');
select test.fails('13.6 no restore after 30 days', format($$select public.restore_expense('%s')$$, test.id('e1')), 'PT404');
select test.as('postgres');
update public.expenses set deleted_at = null where id = test.id('e1');

-- =============================================================== 14. search ===
select test.as('a2');
select test.eq('14.1 text search ignores case',
               (select array_agg(id) from public.list_expenses(jsonb_build_object('couple_id', test.id('ca'), 'q', 'TOIT'))), array[test.id('e1')]);
select test.eq('14.2 amount search: 200 finds ₹200.00',
               (select array_agg(id) from public.list_expenses(jsonb_build_object('couple_id', test.id('ca'), 'q', '200'))), array[test.id('e1')]);
select test.eq('14.3 wildcards are literal',
               (select count(*) from public.list_expenses(jsonb_build_object('couple_id', test.id('ca'), 'q', '%'))), 0::bigint);
select test.eq('14.4 filter by payer and category',
               (select count(*) from public.list_expenses(jsonb_build_object('couple_id', test.id('ca'), 'paid_by', test.id('ma1'),
                                                                              'category_ids', jsonb_build_array(test.cat('ca', 'rent'))))), 3::bigint);
select test.eq('14.5 date range', (select count(*) from public.list_expenses(jsonb_build_object('couple_id', test.id('ca'),
                 'from', current_date - 45, 'to', current_date - 35))), 1::bigint);
create temp table page1 as select * from public.list_expenses(jsonb_build_object('couple_id', test.id('ca'), 'limit', 4));
create temp table page2 as select * from public.list_expenses(jsonb_build_object('couple_id', test.id('ca'), 'limit', 100,
  'cursor', (select jsonb_build_object('spent_on', spent_on, 'created_at', created_at, 'id', id) from page1
             order by spent_on, created_at, id limit 1)));
select test.eq('14.6 pages do not overlap', (select count(*) from page1 join page2 using (id)), 0::bigint);
select test.eq('14.7 pages cover everything', (select count(*) from page1) + (select count(*) from page2),
               (select count(*) from public.expenses where deleted_at is null));

-- ============================================================= 15. insights ===
select test.as('postgres');
select test.put('want_us', (select sum(amount_base_minor) from public.expenses where couple_id = test.id('ca') and deleted_at is null
  and scope = 'shared' and spent_on >= date_trunc('month', current_date))::text);
select test.put('want_me', ((select coalesce(sum(s.owed_minor), 0) from public.expense_shares s join public.expenses e on e.id = s.expense_id
  where s.member_id = test.id('ma1') and e.deleted_at is null and e.spent_on >= date_trunc('month', current_date))
  + (select coalesce(sum(amount_base_minor), 0) from public.expenses where owner_member_id = test.id('ma1') and deleted_at is null
     and spent_on >= date_trunc('month', current_date)))::text);
select test.as('a1');
select test.put('ins', public.insights_month(test.id('ca'), current_date, 'us')::text);
select test.eq('15.1 "us" total', (test.v('ins')::jsonb ->> 'total_minor')::bigint, test.v('want_us')::bigint);
select test.eq('15.2 "me" total = my shares + my personal',
               (public.insights_month(test.id('ca'), current_date, 'me') ->> 'total_minor')::bigint, test.v('want_me')::bigint);
select test.eq('15.3 contribution adds to 100%',
               (select round(sum((c ->> 'paid_pct')::numeric)) from jsonb_array_elements(test.v('ins')::jsonb -> 'contribution') c), 100);
select test.eq('15.4 categories add to the total',
               (select sum((c ->> 'total_minor')::bigint) from jsonb_array_elements(test.v('ins')::jsonb -> 'by_category') c),
               (test.v('ins')::jsonb ->> 'total_minor')::numeric);
select test.eq('15.5 year has 12 months',
               jsonb_array_length(public.insights_year(test.id('ca'), extract(year from current_date)::int) -> 'by_month'), 12);
select test.fails('15.6 unknown view refused', format($$select public.insights_month('%s', current_date, 'them')$$, test.id('ca')), 'PT400');

-- ======================================================= 16. invariants ===
select test.as('postgres');
select test.eq('16.1 shares always add up', (select count(*) from public.expenses e
  where e.scope = 'shared' and exists (select 1 from public.expense_shares s where s.expense_id = e.id)
    and (select sum(owed_minor) from public.expense_shares s where s.expense_id = e.id) <> e.amount_base_minor), 0::bigint);
select test.eq('16.2 every couple''s balances sum to zero',
               (select count(*) from (select couple_id from public.member_balances group by couple_id having sum(net_minor) <> 0) x), 0::bigint);
select test.fails('16.3 database refuses shares that don''t add up',
  format($$update public.expense_shares set owed_minor = owed_minor + 1 where expense_id = '%s' and member_id = '%s'$$,
         test.id('e1'), test.id('ma1')), '23514');
select test.fails('16.4 database refuses shares on a personal expense',
  format($$insert into public.expense_shares values ('%s', '%s', '%s', 0, 0)$$, test.id('ep'), test.id('ca'), test.id('ma2')), '23514');
select test.fails('16.5 database refuses a cross-couple share',
  format($$insert into public.expense_shares values ('%s', '%s', '%s', 0, 0)$$, test.id('e1'), test.id('ca'), test.id('mb1')), '23503');

-- ======================================================== 17. notifications ===
select test.ok('17.1 push hook called with the secret',
               (select count(*) from net.requests where headers ->> 'X-Hook-Secret' = 'test-secret') > 10);
select test.eq('17.2 realtime events carry no amounts',
               (select count(*) from realtime.messages where payload ? 'amount_minor' or payload ? 'diff'), 0::bigint);
create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true)
returns void language plpgsql as $$ begin raise exception 'realtime down'; end $$;
select test.as('a1');
select test.ok('17.3 a realtime outage never blocks a save', (public.save_expense(jsonb_build_object(
  'couple_id', test.id('ca'), 'client_id', gen_random_uuid(), 'amount_minor', 4200))).id is not null);
select test.as('postgres');
create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true)
returns void language sql as $$
  insert into realtime.messages (topic, extension, event, payload, private) values (topic, 'broadcast', event, payload, private)
$$;
select test.ok('17.4 weekly summary for linked couples', public.queue_weekly_summaries() = 2);

-- ============================================== 18. unlink and deletion ===
select test.as('a2');
select public.unlink_couple(test.id('ca'));
select test.as('a1');
select test.eq('18.1 a1 is out', public.my_couple_id(), null::uuid);
select test.eq('18.2 a1 sees no expenses', (select count(*) from public.expenses), 0::bigint);
select test.fails('18.3 a1 cannot write to the old couple',
  format($$select public.save_expense('{"couple_id":"%s","client_id":"%s","amount_minor":1}')$$, test.id('ca'), gen_random_uuid()), 'PT403');
select test.ok('18.4 a1 can start again', public.create_couple('{"me":{"display_name":"Riya"}}') is not null);
select test.as('postgres');
update public.couples set unlinked_at = now() - interval '31 days' where id = test.id('ca');
select public.daily_cleanup();
select test.eq('18.5 purge after 30 days', (select count(*) from public.expenses where couple_id = test.id('ca')), 0::bigint);
select test.eq('18.6 nothing of A left', (select count(*) from public.activity where couple_id = test.id('ca'))
  + (select count(*) from public.members where couple_id = test.id('ca')), 0::bigint);

select test.as('service_role');
select public.prepare_account_deletion(test.uid('b2'));
select test.as('postgres');
delete from auth.users where id = test.uid('b2');
select test.eq('18.7 deleting an account closes the couple', (select status from public.couples where id = test.id('cb')), 'unlinked');
select test.eq('18.8 the deleted account is unlinked from its rows',
               (select count(*) from public.members where user_id = test.uid('b2')), 0::bigint);
select test.as('b1');
select test.ok('18.9 their partner can start again', public.create_couple('{"me":{"display_name":"Meera"}}') is not null);

-- ================================================================ result ===
select test.as('postgres');
\o
select n, label, detail from test.results where not ok order by n;
select test.finish();
