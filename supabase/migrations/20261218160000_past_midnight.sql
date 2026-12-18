-- Shops that close after midnight (18 Dec 2026). A closing time earlier than the opening time
-- means the shop closes the next morning (opens 10:00, closes 01:00). Until it closes, the shop's
-- day is still the date it opened: check-in, check-out, late, the automatic check-out at closing
-- and the live board all use that day. A shift starting after midnight on such a shop is on the
-- next morning too. Opening and closing at the same time is still refused.

alter table public.shop_rules drop constraint shop_rules_check;
alter table public.shop_rules add constraint shop_rules_check check (closes <> opens);

-- A time on a shop's day: on a shop that closes after midnight, a time before opening is the next
-- morning.
create function private.shop_time(p_day date, p_rules public.shop_rules, p_time time)
returns timestamptz
language sql immutable
set search_path = ''
as $$
  select private.ist(p_day, p_time)
    + case when p_rules.closes < p_rules.opens and p_time < p_rules.opens
           then interval '1 day' else interval '0' end;
$$;

-- When a shop's day closes: the same date, or the next morning.
create function private.shop_close(p_day date, p_rules public.shop_rules)
returns timestamptz
language sql immutable
set search_path = ''
as $$
  select private.shop_time(p_day, p_rules, p_rules.closes);
$$;

-- The shop's day now: yesterday while a shop that closes after midnight is still open from it.
create function private.shop_today(p_shop uuid)
returns date
language sql stable security definer
set search_path = ''
as $$
  select case
    when r.id is not null and r.closes < r.opens
      and now() < private.shop_close(private.today() - 1, r)
    then private.today() - 1
    else private.today()
  end
  from private.rules_on(p_shop, private.today() - 1) r;
$$;
revoke execute on function private.shop_today(uuid) from public, anon;

create or replace function pg_temp.patch(fn regprocedure, old text, new text) returns void
language plpgsql as $$
declare
  def text := pg_get_functiondef(fn);
  n int := (length(def) - length(replace(def, old, ''))) / length(old);
begin
  if n <> 1 then
    raise exception 'patch of %: found % times: %', fn, n, old;
  end if;
  execute replace(def, old, new);
end;
$$;

-- Check-in: the shop's day, its real closing, and a shift that may start after midnight.
select pg_temp.patch('public.record_checkin(uuid,uuid,integer,integer)',
  $$  select * into v_existing from public.checkins where employee_id = p_employee and day = v_day;$$,
  $$  v_day := private.shop_today(v_emp.shop_id);
  select * into v_existing from public.checkins where employee_id = p_employee and day = v_day;$$);
select pg_temp.patch('public.record_checkin(uuid,uuid,integer,integer)',
  $$v_close := private.ist(v_day, v_rules.closes);$$,
  $$v_close := private.shop_close(v_day, v_rules);$$);
select pg_temp.patch('public.record_checkin(uuid,uuid,integer,integer)',
  $$coalesce(private.ist(v_day, v_emp.shift_start), v_open)$$,
  $$coalesce(private.shop_time(v_day, v_rules, v_emp.shift_start), v_open)$$);

-- Check-out and half day: the shop's day, so leaving after midnight closes the right check-in.
select pg_temp.patch('public.record_checkout(uuid)',
  $$v_day date := private.today();$$,
  $$v_day date := private.shop_today((select e.shop_id from public.employees e where e.id = p_employee));$$);
select pg_temp.patch('public.half_day_checkout(uuid,text)',
  $$v_day date := private.today();$$,
  $$v_day date := private.shop_today((select e.shop_id from public.employees e where e.id = p_employee));$$);

-- The rules the check-in judges distance against.
select pg_temp.patch('public.checkin_rules(uuid)',
  $$private.rules_on(e.shop_id, private.today())$$,
  $$private.rules_on(e.shop_id, private.shop_today(e.shop_id))$$);

-- The automatic check-out happens at the real closing, the next morning if need be.
select pg_temp.patch('private.close_shop_day(uuid,date)',
  $$v_close := private.ist(p_day, v_rules.closes);$$,
  $$v_close := private.shop_close(p_day, v_rules);$$);

-- The live board: each person on their shop's day.
select pg_temp.patch('public.live_status(uuid)',
  $$left join public.checkins c on c.employee_id = e.id and c.day = v_day$$,
  $$left join public.checkins c on c.employee_id = e.id and c.day = private.shop_today(e.shop_id)$$);
select pg_temp.patch('public.live_status(uuid)',
  $$left join public.day_status d on d.employee_id = e.id and d.day = v_day$$,
  $$left join public.day_status d on d.employee_id = e.id and d.day = private.shop_today(e.shop_id)$$);
select pg_temp.patch('public.live_status(uuid)',
  $$private.is_off_day(e.shop_id, v_day)$$,
  $$private.is_off_day(e.shop_id, private.shop_today(e.shop_id))$$);
select pg_temp.patch('public.live_status(uuid)',
  $$e.join_date <= v_day$$,
  $$e.join_date <= private.shop_today(e.shop_id)$$);
