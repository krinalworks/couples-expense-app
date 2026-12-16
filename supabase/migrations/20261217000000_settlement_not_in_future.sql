-- A payment can't be dated after today in the couple's own time zone. The
-- settle-up screen already stops this; this makes the database refuse it too,
-- so a future-dated payment can't skew a balance until that day comes.
create or replace function public.settlement_not_in_future() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.settled_on > public.couple_today(new.couple_id) then
    raise exception 'a payment can''t be dated in the future' using errcode = 'PT400';
  end if;
  return new;
end $$;

create trigger settlements_not_in_future
  before insert or update of settled_on on public.settlements
  for each row execute function public.settlement_not_in_future();
