-- Settle-up reminders: on the last day of each settle period (monthly, twice a
-- month, or every two weeks from a payday), if one partner owes the other, the
-- feed and both phones get a nudge at about 7 pm the couple's time.

alter table public.activity drop constraint if exists activity_type_check;
alter table public.activity add constraint activity_type_check check (type in (
  'expense_added', 'expense_updated', 'expense_deleted', 'expense_restored',
  'settlement_added', 'settlement_deleted', 'rule_changed', 'settings_changed',
  'budget_alert', 'goal_reached', 'bill_due', 'bill_reminder',
  'partner_joined', 'partner_left', 'weekly_summary', 'settle_reminder'));

create or replace function public.queue_settle_reminders() returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_c      record;
  v_today  date;
  v_end    date;
  v_net    bigint;
  v_owes   uuid;
  v_owed   uuid;
  v_count  integer := 0;
begin
  for v_c in
    select c.* from public.couples c
    where c.status = 'active'
      and extract(hour from now() at time zone c.timezone) = 19
      and exists (select 1 from public.members m where m.couple_id = c.id and m.slot = 2 and m.user_id is not null)
  loop
    v_today := (now() at time zone v_c.timezone)::date;
    select period_end into v_end from public.period_bounds(v_c.id, v_today);
    continue when v_end is distinct from v_today;
    continue when exists (select 1 from public.activity a where a.couple_id = v_c.id and a.type = 'settle_reminder'
                          and (a.diff ->> 'period_end')::date = v_today);
    select net_minor into v_net from public.balance_through(v_c.id, v_today) where slot = 1;
    continue when coalesce(v_net, 0) = 0;
    select id into v_owes from public.members where couple_id = v_c.id and slot = case when v_net < 0 then 1 else 2 end;
    select id into v_owed from public.members where couple_id = v_c.id and slot = case when v_net < 0 then 2 else 1 end;
    insert into public.activity (couple_id, type, entity_type, entity_id, diff)
    values (v_c.id, 'settle_reminder', 'couple', v_c.id,
            jsonb_build_object('from_member_id', v_owes, 'to_member_id', v_owed,
                               'amount_minor', abs(v_net), 'period_end', v_today));
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

revoke all on function public.queue_settle_reminders() from public, anon, authenticated;

select cron.schedule('settle-reminders', '20 * * * *', 'select public.queue_settle_reminders()');

-- ---------------------------------------------------------------- unlink ---
-- After a couple unlinks, each partner keeps 30 days to download a copy (the
-- daily cleanup erases the couple after that). Normal reads go through row
-- level security, which only sees active couples, so these two functions
-- give the caller their own closed couple, read-only, with the same privacy
-- rule: a partner's private expenses stay out.

create or replace function public.my_closed_couple() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
           'couple_id', c.id, 'name', c.name, 'unlinked_at', c.unlinked_at,
           'erase_after', (c.unlinked_at + interval '30 days'),
           'partner_name', (select p.display_name from public.members p where p.couple_id = c.id and p.id <> m.id),
           'unlinked_by_me', exists (select 1 from public.activity a where a.couple_id = c.id and a.type = 'partner_left'
                                     and a.actor_member_id = m.id))
  from public.members m
  join public.couples c on c.id = m.couple_id
  where m.user_id = auth.uid() and c.status = 'unlinked' and c.unlinked_at > now() - interval '30 days'
  order by c.unlinked_at desc
  limit 1
$$;

create or replace function public.closed_couple_export() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_couple uuid;
  v_me     uuid;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = 'PT401';
  end if;
  select c.id, m.id into v_couple, v_me
  from public.members m join public.couples c on c.id = m.couple_id
  where m.user_id = auth.uid() and c.status = 'unlinked' and c.unlinked_at > now() - interval '30 days'
  order by c.unlinked_at desc limit 1;
  if v_couple is null then
    raise exception 'no closed couple to export' using errcode = 'PT404';
  end if;
  return jsonb_build_object(
    'couple', (select jsonb_build_object('name', name, 'base_currency', base_currency, 'timezone', timezone,
                                         'created_at', created_at, 'unlinked_at', unlinked_at)
               from public.couples where id = v_couple),
    'members', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'slot', slot, 'display_name', display_name, 'joined_at', joined_at) order by slot)
                         from public.members where couple_id = v_couple), '[]'),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'kind', kind, 'archived_at', archived_at) order by sort)
                            from public.categories where couple_id = v_couple), '[]'),
    'expenses', coalesce((select jsonb_agg(jsonb_build_object(
                              'id', id, 'spent_on', spent_on, 'title', title, 'note', note, 'amount_minor', amount_minor,
                              'currency', currency, 'category_id', category_id, 'paid_by', paid_by, 'scope', scope,
                              'is_private', is_private, 'split_kind', split_kind, 'deleted_at', deleted_at, 'created_at', created_at)
                            order by spent_on, id)
                          from public.expenses
                          where couple_id = v_couple and deleted_at is null and (not is_private or owner_member_id = v_me)), '[]'),
    'expense_shares', coalesce((select jsonb_agg(jsonb_build_object('expense_id', s.expense_id, 'member_id', s.member_id,
                                                                    'paid_minor', s.paid_minor, 'owed_minor', s.owed_minor) order by s.expense_id)
                                from public.expense_shares s join public.expenses e on e.id = s.expense_id
                                where s.couple_id = v_couple and e.deleted_at is null and (not e.is_private or e.owner_member_id = v_me)), '[]'),
    'settlements', coalesce((select jsonb_agg(jsonb_build_object('settled_on', settled_on, 'from_member_id', from_member_id,
                                                                 'to_member_id', to_member_id, 'amount_minor', amount_minor,
                                                                 'method', method, 'note', note) order by settled_on)
                             from public.settlements where couple_id = v_couple and deleted_at is null), '[]'),
    'budgets', coalesce((select jsonb_agg(jsonb_build_object('category_id', category_id, 'amount_minor', amount_minor,
                                                             'starts_month', starts_month, 'ends_month', ends_month))
                         from public.budgets where couple_id = v_couple), '[]'));
end $$;

revoke all on function public.my_closed_couple() from public, anon;
revoke all on function public.closed_couple_export() from public, anon;
grant execute on function public.my_closed_couple() to authenticated;
grant execute on function public.closed_couple_export() to authenticated;
