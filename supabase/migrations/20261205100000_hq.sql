-- Hazri HQ (the seller's console, copied from Counter HQ) and the subscription lock.
-- ADDITIVE ONLY: new columns with defaults, a new table, new functions and triggers. Nothing the
-- live app already uses is changed or dropped.
--
-- Subscriptions are periods with a custom price per business. An org with NO periods is active
-- (the first client has none yet). After the last period ends + grace_days, the back office
-- locks: staff management, settings, payroll actions. NEVER locked: check-in, auto check-out,
-- employees viewing their own data, the admin Live view (these run as the service role, the
-- cron job, or are reads, which no trigger touches).

alter table public.orgs
  add column if not exists city text check (length(city) <= 80),
  add column if not exists owner_mobile text check (owner_mobile ~ '^\+?[0-9]{10,15}$'),
  add column if not exists employee_limit int not null default 30 check (employee_limit between 1 and 1000),
  add column if not exists grace_days smallint not null default 7 check (grace_days between 0 and 60);

create table public.subscription_periods (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id) on delete cascade,
  starts_on date not null,
  ends_on date not null,
  amount_paise bigint not null default 0 check (amount_paise >= 0),
  paid_on date,
  reference text check (length(reference) <= 120),
  note text check (length(note) <= 500),
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index subscription_periods_org_id_idx on public.subscription_periods (org_id);

alter table public.subscription_periods enable row level security;
revoke all on public.subscription_periods from anon, authenticated;
grant select on public.subscription_periods to authenticated;
create policy "admins read their subscription" on public.subscription_periods
  for select to authenticated using (private.is_admin(org_id));

-- none (no periods: treated as active) | active | grace | locked. Indian dates.
create function private.subscription_state(p_org uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with s as (
    select max(p.ends_on) as ends_on, o.grace_days, (now() at time zone 'Asia/Kolkata')::date as today
    from public.orgs o
    left join public.subscription_periods p on p.org_id = o.id
    where o.id = p_org
    group by o.id, o.grace_days
  )
  select jsonb_build_object(
    'state', case
      when s.ends_on is null then 'none'
      when s.today <= s.ends_on then 'active'
      when s.today <= s.ends_on + s.grace_days then 'grace'
      else 'locked'
    end,
    'endsOn', s.ends_on,
    'graceUntil', s.ends_on + s.grace_days,
    'daysLeft', s.ends_on - s.today)
  from s;
$$;

create function public.my_subscription(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_member(p_org) then
    raise exception 'Not a member of this business.' using errcode = '42501';
  end if;
  return private.subscription_state(p_org);
end $$;

-- ---------------------------------------------------------------------------------------------
-- The lock. Only signed-in people are stopped; the service role (check-in, join, HQ) and the
-- cron job have no auth.uid() and always pass.
-- ---------------------------------------------------------------------------------------------

create function private.guard_back_office()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  if (select auth.uid()) is null or (select auth.role()) = 'service_role' then
    return coalesce(new, old);
  end if;
  if tg_op = 'DELETE' then v_org := old.org_id; else v_org := new.org_id; end if;
  if private.subscription_state(v_org) ->> 'state' = 'locked' then
    raise exception 'Your Hazri subscription has ended, so staff, settings and payroll are locked. Check-in still works. Call Hazri support to renew.'
      using errcode = '42501', hint = 'subscription_locked';
  end if;
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['employees', 'employee_salaries', 'employee_pins', 'devices',
    'join_codes', 'shop_rules', 'holidays', 'advances', 'payouts']
  loop
    execute format(
      'create trigger guard_back_office before insert or update or delete on public.%I
         for each row execute function private.guard_back_office()', t);
  end loop;
end $$;

-- Employee limit (set in HQ): counts active staff when someone is added or switched back on.
create function private.guard_employee_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_limit int; v_count int;
begin
  if not new.is_active or (tg_op = 'UPDATE' and old.is_active) then return new; end if;
  select employee_limit into v_limit from public.orgs where id = new.org_id;
  select count(*) into v_count from public.employees
    where org_id = new.org_id and is_active and id <> new.id;
  if v_count >= v_limit then
    raise exception 'Your plan allows % staff. Call Hazri support to add more.', v_limit
      using errcode = 'P0001', hint = 'employee_limit';
  end if;
  return new;
end $$;

create trigger guard_employee_limit before insert or update of is_active on public.employees
  for each row execute function private.guard_employee_limit();

-- ---------------------------------------------------------------------------------------------
-- HQ functions (service_role only)
-- ---------------------------------------------------------------------------------------------

create function public.hq_next_customer_id()
returns text language sql stable security definer set search_path = '' as $$
  select 'H-' || greatest(1001, coalesce(max(substr(customer_id, 3)::int) + 1, 1001))
  from public.orgs where customer_id ~ '^H-[0-9]+$';
$$;

create function public.hq_list_clients()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(row order by row ->> 'customerId'), '[]')
  from (
    select jsonb_build_object(
      'id', o.id,
      'customerId', o.customer_id,
      'name', o.name,
      'city', o.city,
      'owner', (select jsonb_build_object('name', p.full_name, 'email', u.email)
                from public.memberships m
                join public.profiles p on p.id = m.user_id
                join auth.users u on u.id = m.user_id
                where m.org_id = o.id and m.role = 'owner' limit 1),
      'staffCount', (select count(*) from public.employees e where e.org_id = o.id and e.is_active),
      'employeeLimit', o.employee_limit,
      'subscription', private.subscription_state(o.id),
      'createdAt', o.created_at) as row
    from public.orgs o
  ) x;
$$;

create function public.hq_client(p_org uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', o.id,
    'customerId', o.customer_id,
    'name', o.name,
    'city', o.city,
    'ownerMobile', o.owner_mobile,
    'employeeLimit', o.employee_limit,
    'graceDays', o.grace_days,
    'createdAt', o.created_at,
    'staffCount', (select count(*) from public.employees e where e.org_id = o.id and e.is_active),
    'subscription', private.subscription_state(o.id),
    'shop', (select jsonb_build_object('id', s.id, 'name', s.name, 'rules', to_jsonb(r))
             from public.shops s, lateral private.rules_on(s.id, private.today()) r
             where s.org_id = o.id order by s.created_at limit 1),
    'people', (select coalesce(jsonb_agg(jsonb_build_object(
                 'userId', m.user_id, 'role', m.role, 'name', p.full_name, 'email', u.email,
                 'active', m.is_active, 'lastSignIn', u.last_sign_in_at) order by m.role, p.full_name), '[]')
               from public.memberships m
               join public.profiles p on p.id = m.user_id
               join auth.users u on u.id = m.user_id
               where m.org_id = o.id and m.role in ('owner', 'admin')),
    'periods', (select coalesce(jsonb_agg(to_jsonb(sp) order by sp.starts_on desc), '[]')
                from public.subscription_periods sp where sp.org_id = o.id))
  from public.orgs o where o.id = p_org;
$$;

create function public.hq_update_client(p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.orgs set
    name = coalesce(nullif(trim(p ->> 'name'), ''), name),
    city = nullif(trim(p ->> 'city'), ''),
    owner_mobile = nullif(regexp_replace(coalesce(p ->> 'ownerMobile', ''), '[\s-]', '', 'g'), ''),
    employee_limit = coalesce((p ->> 'employeeLimit')::int, employee_limit),
    grace_days = coalesce((p ->> 'graceDays')::smallint, grace_days)
  where id = (p ->> 'id')::uuid;
  if not found then raise exception 'No such client'; end if;
  insert into public.audit_log (org_id, action, details) values ((p ->> 'id')::uuid, 'hq.update', p);
end $$;

create function public.hq_add_admin(p_org uuid, p_email text, p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  if not exists (select 1 from public.orgs where id = p_org) then raise exception 'No such client'; end if;
  v_user := private.ensure_auth_user(p_email, p_name, null);
  insert into public.memberships (org_id, user_id, role) values (p_org, v_user, 'admin')
    on conflict (org_id, user_id) do update set is_active = true;
  insert into public.audit_log (org_id, action, details)
  values (p_org, 'hq.add_admin', jsonb_build_object('email', p_email));
  return v_user;
end $$;

create function public.hq_save_period(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid;
begin
  if v_id is null then
    insert into public.subscription_periods (org_id, starts_on, ends_on, amount_paise, paid_on, reference, note)
    values ((p ->> 'orgId')::uuid, (p ->> 'startsOn')::date, (p ->> 'endsOn')::date,
      coalesce((p ->> 'amountPaise')::bigint, 0), nullif(p ->> 'paidOn', '')::date,
      nullif(trim(p ->> 'reference'), ''), nullif(trim(p ->> 'note'), ''))
    returning id into v_id;
  else
    update public.subscription_periods set
      starts_on = (p ->> 'startsOn')::date, ends_on = (p ->> 'endsOn')::date,
      amount_paise = coalesce((p ->> 'amountPaise')::bigint, 0),
      paid_on = nullif(p ->> 'paidOn', '')::date,
      reference = nullif(trim(p ->> 'reference'), ''), note = nullif(trim(p ->> 'note'), '')
    where id = v_id and org_id = (p ->> 'orgId')::uuid;
    if not found then raise exception 'No such period'; end if;
  end if;
  return v_id;
end $$;

create function public.hq_delete_period(p_org uuid, p_id uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.subscription_periods where id = p_id and org_id = p_org;
$$;

-- Who may call what: everything new is service-role only, except my_subscription.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and p.proname in ('subscription_state', 'my_subscription', 'guard_back_office',
        'guard_employee_limit', 'hq_next_customer_id', 'hq_list_clients', 'hq_client',
        'hq_update_client', 'hq_add_admin', 'hq_save_period', 'hq_delete_period')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;
grant execute on function public.my_subscription(uuid) to authenticated;
