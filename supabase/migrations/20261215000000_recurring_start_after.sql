-- Repeating costs: let the app say "the first date is already logged".
-- save_recurring_rule takes an optional start_after date; occurrences on or
-- before it are skipped, so turning on Repeat for an expense dated today does
-- not post a second copy of it.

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
  v_after    date := nullif(p ->> 'start_after', '')::date;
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
  while public.recurrence_date(v_anchor, p ->> 'frequency', v_index) < v_today
        or public.recurrence_date(v_anchor, p ->> 'frequency', v_index) <= v_after loop
    v_index := v_index + 1;                    -- start from the next occurrence, today included,
                                               -- skipping any already logged by hand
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
