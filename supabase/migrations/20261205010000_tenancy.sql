-- Hazri tenancy, attendance and pay tables (HAZRI_SPEC §5, §10). Every tenant row has org_id.
-- RLS: admins (owner/admin) see their org; an employee sees only their own rows.
-- Writes go through security-definer RPCs below (audited), never straight from a client.

create extension if not exists pgcrypto with schema extensions;

create type public.org_role as enum ('owner', 'admin', 'employee');
create type public.day_kind as enum ('present', 'late', 'absent', 'leave', 'paid_leave');
create type public.pay_mode as enum ('cash', 'upi', 'bank');

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------

create table public.orgs (
  id uuid primary key default gen_random_uuid(),
  customer_id text not null unique check (customer_id ~ '^H-[0-9]{4,6}$'),
  name text not null check (length(trim(name)) between 1 and 120),
  modules text[] not null default array['attendance', 'payroll']
    check (modules <@ array['attendance', 'payroll', 'selfie', 'wifi', 'push']),
  created_at timestamptz not null default now()
);

create table public.shops (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  created_at timestamptz not null default now(),
  unique (id, org_id)
);
create index shops_org_id_idx on public.shops (org_id);

-- Effective-dated shop rules: timings, location and late rule. A day uses the latest row whose
-- effective_from is on or before it, so old days keep the rules they were judged by.
create table public.shop_rules (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id) on delete cascade,
  shop_id uuid not null,
  effective_from date not null,
  opens time not null,
  closes time not null,
  grace_min int not null default 5 check (grace_min between 0 and 180),
  early_min int not null default 60 check (early_min between 0 and 600),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  radius_m int not null default 50 check (radius_m between 10 and 2000),
  max_accuracy_m int not null default 60 check (max_accuracy_m between 5 and 2000),
  -- 0 = Sunday … 6 = Saturday. Weekly offs are paid.
  weekly_off smallint[] not null default '{0}' check (weekly_off <@ '{0,1,2,3,4,5,6}'),
  free_lates int not null default 2 check (free_lates between 0 and 31),
  late_fine_paise int not null default 10000 check (late_fine_paise between 0 and 10000000),
  late_fine_every boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  check (closes > opens),
  unique (shop_id, effective_from),
  foreign key (shop_id, org_id) references public.shops (id, org_id) on delete cascade
);
create index shop_rules_org_id_idx on public.shop_rules (org_id);

create table public.holidays (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id) on delete cascade,
  shop_id uuid not null,
  day date not null,
  name text not null check (length(trim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  unique (shop_id, day),
  foreign key (shop_id, org_id) references public.shops (id, org_id) on delete cascade
);
create index holidays_org_id_idx on public.holidays (org_id);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (length(trim(full_name)) between 1 and 120),
  created_at timestamptz not null default now()
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.org_role not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (org_id, user_id)
);
create index memberships_org_id_idx on public.memberships (org_id);
create index memberships_user_id_idx on public.memberships (user_id);

create table public.employees (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id) on delete cascade,
  shop_id uuid not null,
  user_id uuid unique references auth.users (id) on delete set null,
  name text not null check (length(trim(name)) between 1 and 120),
  phone text check (phone ~ '^\+?[0-9]{10,15}$'),
  join_date date not null,
  leave_date date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, org_id),
  foreign key (shop_id, org_id) references public.shops (id, org_id)
);
create index employees_org_id_idx on public.employees (org_id);

create table public.employee_salaries (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id) on delete cascade,
  employee_id uuid not null,
  monthly_paise int not null check (monthly_paise between 0 and 100000000),
  effective_from date not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (employee_id, effective_from),
  foreign key (employee_id, org_id) references public.employees (id, org_id) on delete cascade
);
create index employee_salaries_org_id_idx on public.employee_salaries (org_id);

-- PIN hashes: no client role can read or write this table (no grants, no policies).
create table public.employee_pins (
  employee_id uuid primary key,
  org_id uuid not null,
  pin_hash text not null,
  failed int not null default 0,
  locked_at timestamptz,
  updated_at timestamptz not null default now(),
  foreign key (employee_id, org_id) references public.employees (id, org_id) on delete cascade
);

-- The bound phone. One active device per employee; the secret lives only on that phone.
create table public.devices (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  employee_id uuid not null,
  secret_hash text not null,
  label text,
  status text not null default 'active' check (status in ('active', 'revoked')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at timestamptz,
  foreign key (employee_id, org_id) references public.employees (id, org_id) on delete cascade
);
create unique index devices_one_active on public.devices (employee_id) where status = 'active';
create index devices_org_id_idx on public.devices (org_id);

create table public.join_codes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  employee_id uuid not null,
  code_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  foreign key (employee_id, org_id) references public.employees (id, org_id) on delete cascade
);
create index join_codes_org_id_idx on public.join_codes (org_id);
create index join_codes_employee_idx on public.join_codes (employee_id);

create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  employee_id uuid not null,
  day date not null,
  in_at timestamptz not null,
  out_at timestamptz,
  out_kind text check (out_kind in ('auto', 'admin')),
  late boolean not null default false,
  distance_m int,
  accuracy_m int,
  device_id uuid references public.devices (id) on delete set null,
  corrected boolean not null default false,
  created_at timestamptz not null default now(),
  unique (employee_id, day),
  foreign key (employee_id, org_id) references public.employees (id, org_id) on delete cascade
);
create index checkins_org_day_idx on public.checkins (org_id, day);

-- One row per employee per day that has a status. Weekly offs and holidays come from the
-- calendar; days with no row and no check-in before the system started cost nothing.
create table public.day_status (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  employee_id uuid not null,
  day date not null,
  status public.day_kind not null,
  half_day boolean not null default false,
  note text check (length(note) <= 300),
  set_by text not null default 'system' check (set_by in ('system', 'admin')),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  unique (employee_id, day),
  foreign key (employee_id, org_id) references public.employees (id, org_id) on delete cascade
);
create index day_status_org_day_idx on public.day_status (org_id, day);

create table public.advances (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  employee_id uuid not null,
  amount_paise int not null check (amount_paise > 0),
  day date not null,
  mode public.pay_mode not null default 'cash',
  note text check (length(note) <= 300),
  created_by uuid,
  created_at timestamptz not null default now(),
  foreign key (employee_id, org_id) references public.employees (id, org_id) on delete cascade
);
create index advances_org_idx on public.advances (org_id, day);
create index advances_employee_idx on public.advances (employee_id);

create table public.payouts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  employee_id uuid not null,
  -- First day of the salary month this payment is for.
  for_month date not null check (extract(day from for_month) = 1),
  amount_paise int not null check (amount_paise > 0),
  day date not null,
  mode public.pay_mode not null default 'cash',
  note text check (length(note) <= 300),
  created_by uuid,
  created_at timestamptz not null default now(),
  foreign key (employee_id, org_id) references public.employees (id, org_id) on delete cascade
);
create index payouts_org_month_idx on public.payouts (org_id, for_month);
create index payouts_employee_idx on public.payouts (employee_id);

create table public.audit_log (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.orgs (id) on delete cascade,
  actor uuid,
  action text not null,
  employee_id uuid,
  details jsonb not null default '{}',
  at timestamptz not null default now()
);
create index audit_log_org_idx on public.audit_log (org_id, at desc);

-- ---------------------------------------------------------------------------------------------
-- RLS helpers (security definer, so they read memberships without recursing through policies)
-- ---------------------------------------------------------------------------------------------

create schema if not exists private;
grant usage on schema private to authenticated, service_role;

create function private.is_member(target_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.org_id = target_org and m.user_id = (select auth.uid()) and m.is_active
  );
$$;

create function private.is_admin(target_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.org_id = target_org and m.user_id = (select auth.uid()) and m.is_active
      and m.role in ('owner', 'admin')
  );
$$;

create function private.is_me(target_employee uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.employees e
    where e.id = target_employee and e.user_id = (select auth.uid()) and e.is_active
  );
$$;

create function private.shares_org(target_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships mine
    join public.memberships theirs on theirs.org_id = mine.org_id
    where mine.user_id = (select auth.uid()) and mine.is_active
      and mine.role in ('owner', 'admin') and theirs.user_id = target_user
  );
$$;

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Grants and policies. anon reads nothing. Clients only SELECT; writes are RPCs.
-- ---------------------------------------------------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array['orgs', 'shops', 'shop_rules', 'holidays', 'profiles', 'memberships',
    'employees', 'employee_salaries', 'employee_pins', 'devices', 'join_codes', 'checkins',
    'day_status', 'advances', 'payouts', 'audit_log']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

grant select on public.orgs, public.shops, public.shop_rules, public.holidays, public.profiles,
  public.memberships, public.employees, public.employee_salaries, public.checkins,
  public.day_status, public.advances, public.payouts, public.audit_log, public.join_codes
  to authenticated;
-- Never the secret hash.
grant select (id, org_id, employee_id, label, status, created_at, last_seen_at, revoked_at)
  on public.devices to authenticated;

create policy "members read their org" on public.orgs for select to authenticated
  using (private.is_member(id));
create policy "members read their shops" on public.shops for select to authenticated
  using (private.is_member(org_id));
create policy "members read shop rules" on public.shop_rules for select to authenticated
  using (private.is_member(org_id));
create policy "members read holidays" on public.holidays for select to authenticated
  using (private.is_member(org_id));
create policy "own profile or admin's people" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.shares_org(id));
create policy "own membership or admin" on public.memberships for select to authenticated
  using (user_id = (select auth.uid()) or private.is_admin(org_id));
create policy "self or admin" on public.employees for select to authenticated
  using (user_id = (select auth.uid()) or private.is_admin(org_id));

-- Employee-owned rows: the employee reads their own, admins read their org's.
do $$
declare t text;
begin
  foreach t in array array['employee_salaries', 'devices', 'checkins', 'day_status', 'advances',
    'payouts']
  loop
    execute format(
      'create policy "self or admin" on public.%I for select to authenticated
         using (private.is_me(employee_id) or private.is_admin(org_id))', t);
  end loop;
end $$;

create policy "admins read join codes" on public.join_codes for select to authenticated
  using (private.is_admin(org_id));
create policy "admins read the audit log" on public.audit_log for select to authenticated
  using (private.is_admin(org_id));

-- Live screen updates (spec §10: realtime on checkins and day_status). Realtime honours RLS.
alter publication supabase_realtime add table public.checkins, public.day_status;
