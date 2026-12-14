-- Counter link (15 Dec 2026). ADDITIVE ONLY.
-- 1. Check-out from the phone: staff check out themselves, at the shop, with their PIN
--    (out_kind 'self'). The automatic check-out at closing stays for anyone who forgets.
-- 2. More than one shop per business: admins add shops (each with its own location and timings)
--    and move staff between them.
-- 3. A per-business integration key, so Counter (the café POS) can read attendance from the
--    server: IN, OUT and minutes worked per person per shop. Only the key's hash is kept; the
--    key is shown once. Reading only: nothing outside Hazri ever writes attendance.

-- ---------------------------------------------------------------------------------------------
-- 1. Check-out from the phone
-- ---------------------------------------------------------------------------------------------
alter table public.checkins drop constraint if exists checkins_out_kind_check;
alter table public.checkins add constraint checkins_out_kind_check
  check (out_kind in ('auto', 'admin', 'self'));

-- Service role only (the check-in edge function, after device + PIN + location).
create function public.record_checkout(p_employee uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_day date := private.today();
  v_now timestamptz := now();
  v_row public.checkins;
begin
  if (select auth.role()) is distinct from 'service_role' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into v_row from public.checkins where employee_id = p_employee and day = v_day;
  if v_row.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_in', 'message', 'You have not checked in today.');
  end if;
  if v_row.out_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'already_out', 'out_at', v_row.out_at,
      'message', 'You have already checked out today.');
  end if;
  update public.checkins set out_at = v_now, out_kind = 'self' where id = v_row.id;
  return jsonb_build_object('ok', true, 'in_at', v_row.in_at, 'out_at', v_now,
    'minutes', floor(extract(epoch from v_now - v_row.in_at) / 60)::int);
end $$;
revoke all on function public.record_checkout(uuid) from public, anon, authenticated;
grant execute on function public.record_checkout(uuid) to service_role;

-- ---------------------------------------------------------------------------------------------
-- 2. More than one shop
-- ---------------------------------------------------------------------------------------------
create trigger guard_back_office before insert or update or delete on public.shops
  for each row execute function private.guard_back_office();

-- A new shop starts with the rules of one the business already has (timings, late rule, weekly
-- off and, until it is set at the new shop, the same location), from today.
create function public.add_shop(p_org uuid, p_name text, p_copy_from uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_shop uuid;
  v_rules public.shop_rules;
begin
  perform private.require_admin(p_org);
  if length(trim(coalesce(p_name, ''))) not between 1 and 120 then
    raise exception 'Give the shop a name.' using errcode = '22023';
  end if;
  if exists (select 1 from public.shops where org_id = p_org and lower(name) = lower(trim(p_name))) then
    raise exception 'There is already a shop with that name.' using errcode = '23505';
  end if;
  select * into v_rules from public.shop_rules
    where shop_id = p_copy_from and org_id = p_org and effective_from <= private.today()
    order by effective_from desc limit 1;
  if v_rules.id is null then
    raise exception 'Pick a shop to copy the timings from.' using errcode = '22023';
  end if;
  insert into public.shops (org_id, name) values (p_org, trim(p_name)) returning id into v_shop;
  insert into public.shop_rules (org_id, shop_id, effective_from, opens, closes, grace_min,
    early_min, lat, lng, radius_m, max_accuracy_m, weekly_off, free_lates, late_fine_paise,
    late_fine_every)
  values (p_org, v_shop, private.today(), v_rules.opens, v_rules.closes, v_rules.grace_min,
    v_rules.early_min, v_rules.lat, v_rules.lng, v_rules.radius_m, v_rules.max_accuracy_m,
    v_rules.weekly_off, v_rules.free_lates, v_rules.late_fine_paise, v_rules.late_fine_every);
  perform private.audit(p_org, 'add_shop', null, jsonb_build_object('shop', v_shop, 'name', trim(p_name)));
  return v_shop;
end $$;
revoke all on function public.add_shop(uuid, text, uuid) from public, anon;
grant execute on function public.add_shop(uuid, text, uuid) to authenticated;

create function public.rename_shop(p_shop uuid, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select org_id into v_org from public.shops where id = p_shop;
  perform private.require_admin(v_org);
  if length(trim(coalesce(p_name, ''))) not between 1 and 120 then
    raise exception 'Give the shop a name.' using errcode = '22023';
  end if;
  update public.shops set name = trim(p_name) where id = p_shop;
  perform private.audit(v_org, 'rename_shop', null, jsonb_build_object('shop', p_shop, 'name', trim(p_name)));
end $$;
revoke all on function public.rename_shop(uuid, text) from public, anon;
grant execute on function public.rename_shop(uuid, text) to authenticated;

-- From today on the person checks in at the other shop, with its location and timings.
create function public.set_employee_shop(p_employee uuid, p_shop uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid := private.admin_org_of_employee(p_employee);
begin
  if not exists (select 1 from public.shops where id = p_shop and org_id = v_org) then
    raise exception 'That shop is not in this business.' using errcode = '22023';
  end if;
  update public.employees set shop_id = p_shop where id = p_employee;
  perform private.audit(v_org, 'set_employee_shop', p_employee, jsonb_build_object('shop', p_shop));
end $$;
revoke all on function public.set_employee_shop(uuid, uuid) from public, anon;
grant execute on function public.set_employee_shop(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. The integration key (Counter reads attendance)
-- ---------------------------------------------------------------------------------------------
create table public.integration_keys (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id) on delete cascade,
  provider text not null default 'counter' check (provider in ('counter')),
  key_hash text not null unique,
  -- The last 4 characters, so the admin can tell keys apart.
  hint text not null check (length(hint) = 4),
  created_by uuid,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index integration_keys_org_id_idx on public.integration_keys (org_id);
create index integration_keys_created_at_idx on public.integration_keys (created_at);
alter table public.integration_keys enable row level security;
create policy "admins see their keys" on public.integration_keys for select to authenticated
  using (private.is_admin(org_id));
revoke all on public.integration_keys from anon, authenticated;
grant select (id, org_id, provider, hint, created_at, last_used_at, revoked_at)
  on public.integration_keys to authenticated;
create trigger guard_back_office before insert or update or delete on public.integration_keys
  for each row execute function private.guard_back_office();

-- One live key per business: making a new one revokes the old. The key is returned only here.
create function public.create_integration_key(p_org uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_key text := 'hzk_' || encode(extensions.gen_random_bytes(24), 'hex');
begin
  perform private.require_admin(p_org);
  update public.integration_keys set revoked_at = now() where org_id = p_org and revoked_at is null;
  insert into public.integration_keys (org_id, key_hash, hint, created_by)
  values (p_org, private.hash_text(v_key), right(v_key, 4), (select auth.uid()));
  perform private.audit(p_org, 'create_integration_key', null, jsonb_build_object('hint', right(v_key, 4)));
  return v_key;
end $$;
revoke all on function public.create_integration_key(uuid) from public, anon;
grant execute on function public.create_integration_key(uuid) to authenticated;

create function public.revoke_integration_key(p_org uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin(p_org);
  update public.integration_keys set revoked_at = now() where org_id = p_org and revoked_at is null;
  perform private.audit(p_org, 'revoke_integration_key', null, '{}');
end $$;
revoke all on function public.revoke_integration_key(uuid) from public, anon;
grant execute on function public.revoke_integration_key(uuid) to authenticated;

-- Service role only (the integration edge function): the business a key belongs to, its shops
-- and each person's attendance from p_from to p_to (at most 100 days). Filtered by the key's
-- business only; a revoked or unknown key gets null.
create function public.integration_attendance(p_key text, p_from date, p_to date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_key public.integration_keys;
  v_org public.orgs;
begin
  if (select auth.role()) is distinct from 'service_role' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into v_key from public.integration_keys
    where key_hash = private.hash_text(p_key) and revoked_at is null;
  if v_key.id is null then return null; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 100 then
    raise exception 'Ask for at most 100 days.' using errcode = '22023';
  end if;
  update public.integration_keys set last_used_at = now() where id = v_key.id;
  select * into v_org from public.orgs where id = v_key.org_id;

  return jsonb_build_object(
    'org', jsonb_build_object('name', v_org.name, 'customerId', v_org.customer_id),
    'from', p_from, 'to', p_to, 'today', private.today(),
    'shops', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by s.created_at)
      from public.shops s where s.org_id = v_org.id), '[]'),
    'days', coalesce((
      select jsonb_agg(jsonb_build_object(
          'day', x.day, 'shopId', e.shop_id, 'employeeId', e.id, 'name', e.name,
          'status', ds.status, 'halfDay', coalesce(ds.half_day, false),
          'inAt', c.in_at, 'outAt', c.out_at, 'outKind', c.out_kind, 'late', coalesce(c.late, false),
          'minutes', case when c.out_at is not null
                          then floor(extract(epoch from c.out_at - c.in_at) / 60)::int end)
        order by x.day, e.name)
      from public.employees e
      cross join lateral (
        select d.day from public.checkins d where d.employee_id = e.id and d.day between p_from and p_to
        union
        select d.day from public.day_status d where d.employee_id = e.id and d.day between p_from and p_to
      ) x
      left join public.checkins c on c.employee_id = e.id and c.day = x.day
      left join public.day_status ds on ds.employee_id = e.id and ds.day = x.day
      where e.org_id = v_org.id), '[]'));
end $$;
revoke all on function public.integration_attendance(text, date, date) from public, anon, authenticated;
grant execute on function public.integration_attendance(text, date, date) to service_role;
