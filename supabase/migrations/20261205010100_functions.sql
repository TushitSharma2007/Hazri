-- Server-side rules (HAZRI_SPEC §4 "The server decides"): client setup, staff, join codes, PIN,
-- check-in, admin marking, pay records, the live view and the pg_cron closing job.

-- ---------------------------------------------------------------------------------------------
-- Small helpers
-- ---------------------------------------------------------------------------------------------

create function public.health()
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('ok', true, 'at', now());
$$;

create function private.today()
returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Kolkata')::date;
$$;

-- An IST wall-clock time on a day, as an instant.
create function private.ist(p_day date, p_time time)
returns timestamptz language sql immutable set search_path = '' as $$
  select (p_day + p_time) at time zone 'Asia/Kolkata';
$$;

create function private.rules_on(p_shop uuid, p_day date)
returns public.shop_rules language sql stable security definer set search_path = '' as $$
  select r.* from public.shop_rules r
  where r.shop_id = p_shop and r.effective_from <= p_day
  order by r.effective_from desc
  limit 1;
$$;

create function private.is_off_day(p_shop uuid, p_day date)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(extract(dow from p_day)::smallint = any ((private.rules_on(p_shop, p_day)).weekly_off), false)
      or exists (select 1 from public.holidays h where h.shop_id = p_shop and h.day = p_day);
$$;

create function private.audit(p_org uuid, p_action text, p_employee uuid, p_details jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_log (org_id, actor, action, employee_id, details)
  values (p_org, (select auth.uid()), p_action, p_employee, coalesce(p_details, '{}'));
$$;

-- Raises unless the caller is an owner/admin of the employee's org. Returns the org.
create function private.admin_org_of_employee(p_employee uuid)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid;
begin
  select org_id into v_org from public.employees where id = p_employee;
  if v_org is null or not private.is_admin(v_org) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return v_org;
end $$;

create function private.require_admin(p_org uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if p_org is null or not private.is_admin(p_org) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
end $$;

create function private.hash_text(p_text text)
returns text language sql immutable set search_path = '' as $$
  select encode(extensions.digest(p_text, 'sha256'), 'hex');
$$;

-- 8 characters, no look-alikes (0/O, 1/I/L).
create function private.random_code()
returns text language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  bytes bytea := extensions.gen_random_bytes(8);
  code text := '';
begin
  for i in 0..7 loop
    code := code || substr(alphabet, (get_byte(bytes, i) % length(alphabet)) + 1, 1);
  end loop;
  return code;
end $$;

-- A fresh single-use join code (30 minutes); older unused codes stop working.
create function private.new_join_code(p_employee uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
  v_code text;
  v_expires timestamptz := now() + interval '30 minutes';
begin
  select org_id into v_org from public.employees where id = p_employee and is_active;
  if v_org is null then raise exception 'Employee not found or switched off'; end if;
  update public.join_codes set used_at = now()
    where employee_id = p_employee and used_at is null;
  loop
    v_code := private.random_code();
    begin
      insert into public.join_codes (org_id, employee_id, code_hash, expires_at, created_by)
      values (v_org, p_employee, private.hash_text(v_code), v_expires, (select auth.uid()));
      exit;
    exception when unique_violation then
      -- astronomically rare; try another code
    end;
  end loop;
  return jsonb_build_object('employee_id', p_employee, 'code', v_code, 'expires_at', v_expires);
end $$;

-- ---------------------------------------------------------------------------------------------
-- New client (no HQ app yet): service role / SQL editor only. Re-runnable for each new client.
-- ---------------------------------------------------------------------------------------------

create function private.ensure_auth_user(p_email text, p_name text, p_password text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(trim(p_email));
  v_id uuid;
begin
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Not an email address: %', p_email;
  end if;
  select id into v_id from auth.users where lower(email) = v_email;
  if v_id is null then
    v_id := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated',
      v_email,
      extensions.crypt(coalesce(nullif(p_password, ''),
        encode(extensions.gen_random_bytes(24), 'hex')), extensions.gen_salt('bf')),
      now(), '{"provider":"email","providers":["email"]}',
      jsonb_build_object('full_name', p_name), now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, provider, identity_data,
      last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_id, v_id::text, 'email',
      jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
      now(), now(), now());
  elsif nullif(p_password, '') is not null then
    update auth.users
      set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
          updated_at = now()
      where id = v_id;
  end if;
  insert into public.profiles (id, full_name) values (v_id, coalesce(nullif(trim(p_name), ''), v_email))
    on conflict (id) do update set full_name = excluded.full_name;
  return v_id;
end $$;

create function public.setup_client(
  p_customer_id text,
  p_business text,
  p_shop text,
  p_owner_email text,
  p_owner_name text,
  p_lat double precision,
  p_lng double precision,
  p_opens time,
  p_closes time,
  p_admins jsonb default '[]',
  p_owner_password text default null,
  p_radius_m int default 50,
  p_max_accuracy_m int default 60,
  p_grace_min int default 5,
  p_weekly_off smallint[] default '{0}',
  p_free_lates int default 2,
  p_late_fine_paise int default 10000,
  p_late_fine_every boolean default true
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
  v_shop uuid;
  v_user uuid;
  v_admin jsonb;
begin
  if exists (select 1 from public.orgs where customer_id = p_customer_id) then
    raise exception 'Customer % already exists', p_customer_id;
  end if;

  insert into public.orgs (customer_id, name) values (p_customer_id, p_business)
    returning id into v_org;
  insert into public.shops (org_id, name) values (v_org, p_shop) returning id into v_shop;
  -- The first rules apply to every earlier day too.
  insert into public.shop_rules (org_id, shop_id, effective_from, opens, closes, grace_min,
    lat, lng, radius_m, max_accuracy_m, weekly_off, free_lates, late_fine_paise, late_fine_every)
  values (v_org, v_shop, date '2000-01-01', p_opens, p_closes, p_grace_min, p_lat, p_lng,
    p_radius_m, p_max_accuracy_m, p_weekly_off, p_free_lates, p_late_fine_paise,
    p_late_fine_every);

  v_user := private.ensure_auth_user(p_owner_email, p_owner_name, p_owner_password);
  insert into public.memberships (org_id, user_id, role) values (v_org, v_user, 'owner');

  for v_admin in select * from jsonb_array_elements(coalesce(p_admins, '[]'))
  loop
    v_user := private.ensure_auth_user(v_admin ->> 'email', v_admin ->> 'name',
      v_admin ->> 'password');
    insert into public.memberships (org_id, user_id, role) values (v_org, v_user, 'admin')
      on conflict (org_id, user_id) do nothing;
  end loop;

  insert into public.audit_log (org_id, action, details)
  values (v_org, 'client.setup', jsonb_build_object('customer_id', p_customer_id));
  return jsonb_build_object('org_id', v_org, 'shop_id', v_shop, 'customer_id', p_customer_id);
end $$;

-- ---------------------------------------------------------------------------------------------
-- Staff (owner/admin)
-- ---------------------------------------------------------------------------------------------

-- Quick add: [{name, phone, monthly_paise, join_date, opening_advance_paise}] → codes.
create function public.add_employees(p_shop uuid, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
  v_row jsonb;
  v_emp uuid;
  v_out jsonb := '[]';
  v_code jsonb;
  v_advance int;
begin
  select org_id into v_org from public.shops where id = p_shop;
  perform private.require_admin(v_org);
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'Add at least one person';
  end if;

  for v_row in select * from jsonb_array_elements(p_rows)
  loop
    insert into public.employees (org_id, shop_id, name, phone, join_date)
    values (v_org, p_shop, trim(v_row ->> 'name'), nullif(trim(v_row ->> 'phone'), ''),
      coalesce((v_row ->> 'join_date')::date, private.today()))
    returning id into v_emp;

    insert into public.employee_salaries (org_id, employee_id, monthly_paise, effective_from, created_by)
    values (v_org, v_emp, (v_row ->> 'monthly_paise')::int, date '2000-01-01', (select auth.uid()));

    v_advance := coalesce((v_row ->> 'opening_advance_paise')::int, 0);
    if v_advance > 0 then
      insert into public.advances (org_id, employee_id, amount_paise, day, mode, note, created_by)
      values (v_org, v_emp, v_advance, private.today(), 'cash', 'Opening balance',
        (select auth.uid()));
    end if;

    v_code := private.new_join_code(v_emp);
    perform private.audit(v_org, 'employee.add', v_emp, v_row);
    v_out := v_out || jsonb_build_array(v_code || jsonb_build_object(
      'name', trim(v_row ->> 'name'), 'phone', nullif(trim(v_row ->> 'phone'), '')));
  end loop;
  return v_out;
end $$;

create function public.update_employee(
  p_employee uuid, p_name text, p_phone text, p_join_date date, p_monthly_paise int,
  p_salary_from date default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid := private.admin_org_of_employee(p_employee);
  v_current int;
  v_from date := coalesce(p_salary_from, date_trunc('month', private.today())::date);
begin
  update public.employees
    set name = trim(p_name), phone = nullif(trim(p_phone), ''), join_date = p_join_date
    where id = p_employee;

  select monthly_paise into v_current from public.employee_salaries
    where employee_id = p_employee order by effective_from desc limit 1;
  if v_current is distinct from p_monthly_paise then
    insert into public.employee_salaries (org_id, employee_id, monthly_paise, effective_from, created_by)
    values (v_org, p_employee, p_monthly_paise, v_from, (select auth.uid()))
    on conflict (employee_id, effective_from)
      do update set monthly_paise = excluded.monthly_paise, created_by = excluded.created_by;
  end if;
  perform private.audit(v_org, 'employee.update', p_employee, jsonb_build_object(
    'name', p_name, 'phone', p_phone, 'join_date', p_join_date,
    'monthly_paise', p_monthly_paise, 'salary_from', v_from));
end $$;

create function private.revoke_devices(p_employee uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  update public.devices set status = 'revoked', revoked_at = now()
    where employee_id = p_employee and status = 'active';
  select user_id into v_user from public.employees where id = p_employee;
  if v_user is not null then
    delete from auth.sessions where user_id = v_user; -- signs the phone out
  end if;
end $$;

create function public.set_employee_active(p_employee uuid, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid := private.admin_org_of_employee(p_employee);
begin
  update public.employees
    set is_active = p_active, leave_date = case when p_active then null else private.today() end
    where id = p_employee;
  update public.memberships m set is_active = p_active
    from public.employees e where e.id = p_employee and m.user_id = e.user_id and m.org_id = v_org;
  if not p_active then
    perform private.revoke_devices(p_employee);
    update public.join_codes set used_at = now() where employee_id = p_employee and used_at is null;
  end if;
  perform private.audit(v_org, case when p_active then 'employee.activate' else 'employee.deactivate' end,
    p_employee, '{}');
end $$;

create function public.create_join_code(p_employee uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_org uuid := private.admin_org_of_employee(p_employee);
begin
  perform private.audit(v_org, 'join_code.create', p_employee, '{}');
  return private.new_join_code(p_employee);
end $$;

-- Forgets the PIN; the employee sets a new one by entering a fresh join code on their phone.
create function public.reset_pin(p_employee uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_org uuid := private.admin_org_of_employee(p_employee);
begin
  delete from public.employee_pins where employee_id = p_employee;
  perform private.audit(v_org, 'pin.reset', p_employee, '{}');
  return private.new_join_code(p_employee);
end $$;

create function public.revoke_device(p_employee uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid := private.admin_org_of_employee(p_employee);
begin
  perform private.revoke_devices(p_employee);
  perform private.audit(v_org, 'device.revoke', p_employee, '{}');
end $$;

-- ---------------------------------------------------------------------------------------------
-- Employee phone: join code → PIN → bound device; PIN checks (service role, via edge functions)
-- ---------------------------------------------------------------------------------------------

create function public.join_code_lookup(p_code text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  select jsonb_build_object('employee_id', e.id, 'user_id', e.user_id, 'name', e.name,
      'org_id', e.org_id,
      -- a login left over from an earlier attempt that failed half-way
      'auth_id', (select u.id from auth.users u where u.email = 'e-' || e.id || '@staff.invalid'))
    into v
    from public.join_codes c join public.employees e on e.id = c.employee_id
    where c.code_hash = private.hash_text(upper(replace(trim(p_code), ' ', '')))
      and c.used_at is null and c.expires_at > now() and e.is_active;
  return v; -- null when the code is wrong, used or expired
end $$;

create function public.redeem_join_code(
  p_code text, p_pin text, p_device_secret text, p_label text, p_user_id uuid
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_code public.join_codes;
  v_emp public.employees;
  v_device uuid;
begin
  if p_pin !~ '^[0-9]{4}$' then raise exception 'PIN must be 4 digits'; end if;
  if length(p_device_secret) < 32 then raise exception 'Bad device secret'; end if;

  select * into v_code from public.join_codes
    where code_hash = private.hash_text(upper(replace(trim(p_code), ' ', '')))
      and used_at is null and expires_at > now()
    for update;
  if v_code.id is null then
    return jsonb_build_object('ok', false, 'reason', 'bad_code');
  end if;
  select * into v_emp from public.employees where id = v_code.employee_id and is_active;
  if v_emp.id is null then return jsonb_build_object('ok', false, 'reason', 'bad_code'); end if;

  update public.join_codes set used_at = now() where id = v_code.id;

  if v_emp.user_id is null then
    update public.employees set user_id = p_user_id where id = v_emp.id;
    insert into public.profiles (id, full_name) values (p_user_id, v_emp.name)
      on conflict (id) do update set full_name = excluded.full_name;
    insert into public.memberships (org_id, user_id, role) values (v_emp.org_id, p_user_id, 'employee')
      on conflict (org_id, user_id) do update set is_active = true;
  elsif v_emp.user_id <> p_user_id then
    raise exception 'Login mismatch';
  end if;

  -- A new phone replaces the old one (spec §5: the old device is revoked).
  perform private.revoke_devices(v_emp.id);
  insert into public.devices (org_id, employee_id, secret_hash, label, last_seen_at)
  values (v_emp.org_id, v_emp.id, private.hash_text(p_device_secret), left(p_label, 120), now())
  returning id into v_device;

  insert into public.employee_pins (employee_id, org_id, pin_hash)
  values (v_emp.id, v_emp.org_id, extensions.crypt(p_pin, extensions.gen_salt('bf')))
  on conflict (employee_id) do update
    set pin_hash = excluded.pin_hash, failed = 0, locked_at = null, updated_at = now();

  insert into public.audit_log (org_id, actor, action, employee_id, details)
  values (v_emp.org_id, p_user_id, 'device.bind', v_emp.id,
    jsonb_build_object('device_id', v_device, 'label', p_label));
  return jsonb_build_object('ok', true, 'device_id', v_device, 'employee_id', v_emp.id);
end $$;

-- Device + secret + PIN. 5 wrong PINs lock it until an admin resets the PIN.
create function public.verify_device_pin(p_device_id uuid, p_device_secret text, p_pin text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_device public.devices;
  v_emp public.employees;
  v_pin public.employee_pins;
  v_email text;
begin
  select * into v_device from public.devices where id = p_device_id;
  if v_device.id is null or v_device.status <> 'active'
     or v_device.secret_hash <> private.hash_text(coalesce(p_device_secret, '')) then
    return jsonb_build_object('ok', false, 'reason', 'device',
      'message', 'This phone is not registered any more. Ask your admin for a new join code.');
  end if;
  select * into v_emp from public.employees where id = v_device.employee_id and is_active;
  if v_emp.id is null then
    return jsonb_build_object('ok', false, 'reason', 'device',
      'message', 'Your login is switched off. Talk to your admin.');
  end if;
  select * into v_pin from public.employee_pins where employee_id = v_emp.id for update;
  if v_pin.employee_id is null or v_pin.locked_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'locked',
      'message', 'PIN locked. Ask your admin to reset it.');
  end if;
  if v_pin.pin_hash <> extensions.crypt(coalesce(p_pin, ''), v_pin.pin_hash) then
    update public.employee_pins
      set failed = failed + 1,
          locked_at = case when failed + 1 >= 5 then now() end,
          updated_at = now()
      where employee_id = v_emp.id;
    if v_pin.failed + 1 >= 5 then
      return jsonb_build_object('ok', false, 'reason', 'locked',
        'message', 'PIN locked after 5 wrong tries. Ask your admin to reset it.');
    end if;
    return jsonb_build_object('ok', false, 'reason', 'wrong_pin', 'tries_left', 4 - v_pin.failed,
      'message', format('Wrong PIN. %s tries left.', 4 - v_pin.failed));
  end if;

  update public.employee_pins set failed = 0, updated_at = now() where employee_id = v_emp.id;
  update public.devices set last_seen_at = now() where id = v_device.id;
  select email into v_email from auth.users where id = v_emp.user_id;
  return jsonb_build_object('ok', true, 'employee_id', v_emp.id, 'device_id', v_device.id,
    'email', v_email);
end $$;

-- Today's shop rules for an employee (for the check-in function's distance check).
create function public.checkin_rules(p_employee uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(r) from public.employees e,
    lateral private.rules_on(e.shop_id, private.today()) r
  where e.id = p_employee;
$$;

-- Stores the check-in with SERVER time and decides late (spec §6.1, §6.4). Distance and accuracy
-- were already judged by the check-in function against these same rules.
create function public.record_checkin(
  p_employee uuid, p_device uuid, p_distance_m int, p_accuracy_m int
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_emp public.employees;
  v_now timestamptz := now();
  v_day date := private.today();
  v_rules public.shop_rules;
  v_open timestamptz;
  v_close timestamptz;
  v_existing public.checkins;
  v_off boolean;
  v_late boolean;
  v_lates int;
begin
  select * into v_emp from public.employees where id = p_employee and is_active;
  if v_emp.id is null then return jsonb_build_object('ok', false, 'reason', 'inactive',
    'message', 'Your login is switched off.'); end if;

  select * into v_existing from public.checkins where employee_id = p_employee and day = v_day;
  if v_existing.id is not null then
    return jsonb_build_object('ok', false, 'reason', 'already', 'in_at', v_existing.in_at,
      'late', v_existing.late, 'message', 'You have already checked in today.');
  end if;

  v_rules := private.rules_on(v_emp.shop_id, v_day);
  v_open := private.ist(v_day, v_rules.opens);
  v_close := private.ist(v_day, v_rules.closes);
  if v_now < v_open - make_interval(mins => v_rules.early_min) then
    return jsonb_build_object('ok', false, 'reason', 'early', 'message',
      format('Check-in opens at %s.',
        to_char((v_open - make_interval(mins => v_rules.early_min)) at time zone 'Asia/Kolkata',
          'FMHH12:MI AM')));
  end if;
  if v_now >= v_close then
    return jsonb_build_object('ok', false, 'reason', 'closed',
      'message', 'The shop has closed for today.');
  end if;

  v_off := private.is_off_day(v_emp.shop_id, v_day);
  v_late := not v_off and v_now > v_open + make_interval(mins => v_rules.grace_min);

  insert into public.checkins (org_id, employee_id, day, in_at, late, distance_m, accuracy_m, device_id)
  values (v_emp.org_id, p_employee, v_day, v_now, v_late, p_distance_m, p_accuracy_m, p_device);

  insert into public.day_status (org_id, employee_id, day, status, set_by)
  values (v_emp.org_id, p_employee, v_day, case when v_late then 'late' else 'present' end::public.day_kind,
    'system')
  on conflict (employee_id, day) do update
    set status = excluded.status, updated_at = now();

  select count(*) into v_lates from public.day_status
    where employee_id = p_employee and status = 'late'
      and day >= date_trunc('month', v_day)::date and day <= v_day;

  return jsonb_build_object('ok', true, 'in_at', v_now, 'late', v_late, 'late_count', v_lates,
    'free_lates', v_rules.free_lates, 'late_fine_paise', v_rules.late_fine_paise,
    'late_fine_every', v_rules.late_fine_every);
end $$;

-- ---------------------------------------------------------------------------------------------
-- Settings (owner/admin)
-- ---------------------------------------------------------------------------------------------

create function public.save_rules(
  p_shop uuid,
  p_effective_from date,
  p_opens time,
  p_closes time,
  p_grace_min int,
  p_lat double precision,
  p_lng double precision,
  p_radius_m int,
  p_max_accuracy_m int,
  p_weekly_off smallint[],
  p_free_lates int,
  p_late_fine_paise int,
  p_late_fine_every boolean
)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select org_id into v_org from public.shops where id = p_shop;
  perform private.require_admin(v_org);
  insert into public.shop_rules (org_id, shop_id, effective_from, opens, closes, grace_min, lat, lng,
    radius_m, max_accuracy_m, weekly_off, free_lates, late_fine_paise, late_fine_every, created_by)
  values (v_org, p_shop, p_effective_from, p_opens, p_closes, p_grace_min, p_lat, p_lng, p_radius_m,
    p_max_accuracy_m, p_weekly_off, p_free_lates, p_late_fine_paise, p_late_fine_every,
    (select auth.uid()))
  on conflict (shop_id, effective_from) do update set
    opens = excluded.opens, closes = excluded.closes, grace_min = excluded.grace_min,
    lat = excluded.lat, lng = excluded.lng, radius_m = excluded.radius_m,
    max_accuracy_m = excluded.max_accuracy_m, weekly_off = excluded.weekly_off,
    free_lates = excluded.free_lates, late_fine_paise = excluded.late_fine_paise,
    late_fine_every = excluded.late_fine_every, created_by = excluded.created_by,
    created_at = now();
  perform private.audit(v_org, 'rules.save', null, jsonb_build_object(
    'effective_from', p_effective_from, 'opens', p_opens, 'closes', p_closes,
    'grace_min', p_grace_min, 'lat', p_lat, 'lng', p_lng, 'radius_m', p_radius_m,
    'max_accuracy_m', p_max_accuracy_m, 'weekly_off', p_weekly_off, 'free_lates', p_free_lates,
    'late_fine_paise', p_late_fine_paise, 'late_fine_every', p_late_fine_every));
end $$;

create function public.add_holiday(p_shop uuid, p_day date, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select org_id into v_org from public.shops where id = p_shop;
  perform private.require_admin(v_org);
  insert into public.holidays (org_id, shop_id, day, name) values (v_org, p_shop, p_day, trim(p_name))
    on conflict (shop_id, day) do update set name = excluded.name;
  -- A holiday is paid: undo automatic absences already set for that day.
  delete from public.day_status
    where org_id = v_org and day = p_day and status = 'absent' and set_by = 'system';
  perform private.audit(v_org, 'holiday.add', null, jsonb_build_object('day', p_day, 'name', p_name));
end $$;

create function public.remove_holiday(p_holiday uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_day date;
begin
  select org_id, day into v_org, v_day from public.holidays where id = p_holiday;
  perform private.require_admin(v_org);
  delete from public.holidays where id = p_holiday;
  perform private.audit(v_org, 'holiday.remove', null, jsonb_build_object('day', v_day));
end $$;

-- ---------------------------------------------------------------------------------------------
-- Attendance marking (admins only; audited)
-- ---------------------------------------------------------------------------------------------

-- p_status: present | late | absent | leave | paid_leave | clear (remove the mark).
create function public.mark_day(
  p_employee uuid, p_day date, p_status text, p_half_day boolean, p_note text
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid := private.admin_org_of_employee(p_employee);
  v_before jsonb;
begin
  select to_jsonb(d) into v_before from public.day_status d
    where employee_id = p_employee and day = p_day;
  if p_status = 'clear' then
    delete from public.day_status where employee_id = p_employee and day = p_day;
  else
    insert into public.day_status (org_id, employee_id, day, status, half_day, note, set_by, updated_by)
    values (v_org, p_employee, p_day, p_status::public.day_kind, coalesce(p_half_day, false),
      nullif(trim(p_note), ''), 'admin', (select auth.uid()))
    on conflict (employee_id, day) do update set
      status = excluded.status, half_day = excluded.half_day, note = excluded.note,
      set_by = 'admin', updated_by = excluded.updated_by, updated_at = now();
  end if;
  perform private.audit(v_org, 'day.mark', p_employee, jsonb_build_object(
    'day', p_day, 'status', p_status, 'half_day', p_half_day, 'note', p_note, 'before', v_before));
end $$;

-- Sets or corrects a check-in (and optionally the check-out) time, IST wall clock.
create function public.correct_checkin(
  p_employee uuid, p_day date, p_in time, p_out time, p_note text
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid := private.admin_org_of_employee(p_employee);
  v_emp public.employees;
  v_rules public.shop_rules;
  v_in timestamptz := private.ist(p_day, p_in);
  v_late boolean;
  v_before jsonb;
begin
  if nullif(trim(p_note), '') is null then raise exception 'Add a reason'; end if;
  select * into v_emp from public.employees where id = p_employee;
  v_rules := private.rules_on(v_emp.shop_id, p_day);
  v_late := not private.is_off_day(v_emp.shop_id, p_day)
    and v_in > private.ist(p_day, v_rules.opens) + make_interval(mins => v_rules.grace_min);
  select to_jsonb(c) into v_before from public.checkins c where employee_id = p_employee and day = p_day;

  insert into public.checkins (org_id, employee_id, day, in_at, out_at, out_kind, late, corrected)
  values (v_org, p_employee, p_day, v_in, case when p_out is not null then private.ist(p_day, p_out) end,
    case when p_out is not null then 'admin' end, v_late, true)
  on conflict (employee_id, day) do update set
    in_at = excluded.in_at,
    out_at = coalesce(excluded.out_at, public.checkins.out_at),
    out_kind = coalesce(excluded.out_kind, public.checkins.out_kind),
    late = excluded.late, corrected = true;

  insert into public.day_status (org_id, employee_id, day, status, note, set_by, updated_by)
  values (v_org, p_employee, p_day, case when v_late then 'late' else 'present' end::public.day_kind,
    trim(p_note), 'admin', (select auth.uid()))
  on conflict (employee_id, day) do update set
    status = excluded.status, note = excluded.note, set_by = 'admin',
    updated_by = excluded.updated_by, updated_at = now();

  perform private.audit(v_org, 'checkin.correct', p_employee, jsonb_build_object(
    'day', p_day, 'in', p_in, 'out', p_out, 'note', p_note, 'before', v_before));
end $$;

-- ---------------------------------------------------------------------------------------------
-- Advances and payouts (admins only; audited)
-- ---------------------------------------------------------------------------------------------

create function public.record_advance(
  p_employee uuid, p_amount_paise int, p_day date, p_mode text, p_note text
)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid := private.admin_org_of_employee(p_employee);
begin
  insert into public.advances (org_id, employee_id, amount_paise, day, mode, note, created_by)
  values (v_org, p_employee, p_amount_paise, p_day, p_mode::public.pay_mode, nullif(trim(p_note), ''),
    (select auth.uid()));
  perform private.audit(v_org, 'advance.add', p_employee, jsonb_build_object(
    'amount_paise', p_amount_paise, 'day', p_day, 'mode', p_mode, 'note', p_note));
end $$;

create function public.record_payout(
  p_employee uuid, p_for_month date, p_amount_paise int, p_day date, p_mode text, p_note text
)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid := private.admin_org_of_employee(p_employee);
begin
  insert into public.payouts (org_id, employee_id, for_month, amount_paise, day, mode, note, created_by)
  values (v_org, p_employee, date_trunc('month', p_for_month)::date, p_amount_paise, p_day,
    p_mode::public.pay_mode, nullif(trim(p_note), ''), (select auth.uid()));
  perform private.audit(v_org, 'payout.add', p_employee, jsonb_build_object(
    'for_month', p_for_month, 'amount_paise', p_amount_paise, 'day', p_day, 'mode', p_mode));
end $$;

create function public.delete_money_entry(p_kind text, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_emp uuid; v_row jsonb;
begin
  if p_kind = 'advance' then
    select org_id, employee_id, to_jsonb(a) into v_org, v_emp, v_row from public.advances a where id = p_id;
    perform private.require_admin(v_org);
    delete from public.advances where id = p_id;
  elsif p_kind = 'payout' then
    select org_id, employee_id, to_jsonb(p) into v_org, v_emp, v_row from public.payouts p where id = p_id;
    perform private.require_admin(v_org);
    delete from public.payouts where id = p_id;
  else
    raise exception 'Unknown kind';
  end if;
  perform private.audit(v_org, p_kind || '.delete', v_emp, v_row);
end $$;

-- ---------------------------------------------------------------------------------------------
-- Live view (admins): one row per active employee for today, IST
-- ---------------------------------------------------------------------------------------------

create function public.live_status(p_org uuid)
returns table (
  employee_id uuid, name text, status text, in_at timestamptz, out_at timestamptz,
  late boolean, half_day boolean
)
language plpgsql stable security definer set search_path = '' as $$
declare v_day date := private.today();
begin
  perform private.require_admin(p_org);
  return query
  select e.id, e.name,
    case
      when d.status in ('leave', 'paid_leave') then 'leave'
      when d.status = 'absent' then 'absent'
      when c.id is not null and d.half_day then 'half_day'
      when c.id is not null and c.out_at is not null then 'out'
      when c.id is not null and c.late then 'late'
      when c.id is not null then 'in'
      when private.is_off_day(e.shop_id, v_day) then 'off'
      else 'not_yet'
    end,
    c.in_at, c.out_at, coalesce(c.late, false), coalesce(d.half_day, false)
  from public.employees e
  left join public.checkins c on c.employee_id = e.id and c.day = v_day
  left join public.day_status d on d.employee_id = e.id and d.day = v_day
  where e.org_id = p_org and e.is_active and e.join_date <= v_day
  order by e.name;
end $$;

-- ---------------------------------------------------------------------------------------------
-- Closing job (pg_cron, every minute): auto check-out at closing; Absent for no-shows
-- ---------------------------------------------------------------------------------------------

create function private.close_shop_day(p_shop uuid, p_day date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_rules public.shop_rules := private.rules_on(p_shop, p_day);
  v_close timestamptz;
begin
  if v_rules.id is null then return; end if;
  v_close := private.ist(p_day, v_rules.closes);
  if now() < v_close then return; end if;

  update public.checkins c set out_at = greatest(v_close, c.in_at), out_kind = 'auto'
    from public.employees e
    where c.employee_id = e.id and e.shop_id = p_shop and c.day = p_day and c.out_at is null;

  if not private.is_off_day(p_shop, p_day) then
    insert into public.day_status (org_id, employee_id, day, status, set_by)
    select e.org_id, e.id, p_day, 'absent', 'system'
    from public.employees e
    where e.shop_id = p_shop and e.is_active and e.join_date <= p_day
      and (e.leave_date is null or e.leave_date >= p_day)
      -- Only people already in Hazri before that day closed: adding staff on set-up day must
      -- not mark them absent for the days before.
      and e.created_at < v_close
      and not exists (select 1 from public.checkins c where c.employee_id = e.id and c.day = p_day)
    on conflict (employee_id, day) do nothing;
  end if;
end $$;

create function private.tick()
returns void language plpgsql security definer set search_path = '' as $$
declare v_shop uuid;
begin
  for v_shop in select id from public.shops loop
    perform private.close_shop_day(v_shop, private.today() - 1);
    perform private.close_shop_day(v_shop, private.today());
  end loop;
end $$;

create extension if not exists pg_cron;
select cron.schedule('hazri-tick', '* * * * *', $$select private.tick()$$);

-- ---------------------------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------------------------

do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

-- RLS helpers are used inside policies, so the signed-in role needs them.
grant execute on function private.is_member(uuid), private.is_admin(uuid), private.is_me(uuid),
  private.shares_org(uuid) to authenticated;

grant execute on function public.health() to anon, authenticated;
grant execute on function
  public.add_employees(uuid, jsonb),
  public.update_employee(uuid, text, text, date, int, date),
  public.set_employee_active(uuid, boolean),
  public.create_join_code(uuid),
  public.reset_pin(uuid),
  public.revoke_device(uuid),
  public.save_rules(uuid, date, time, time, int, double precision, double precision, int, int,
    smallint[], int, int, boolean),
  public.add_holiday(uuid, date, text),
  public.remove_holiday(uuid),
  public.mark_day(uuid, date, text, boolean, text),
  public.correct_checkin(uuid, date, time, time, text),
  public.record_advance(uuid, int, date, text, text),
  public.record_payout(uuid, date, int, date, text, text),
  public.delete_money_entry(text, uuid),
  public.live_status(uuid)
  to authenticated;
-- setup_client, join_code_lookup, redeem_join_code, verify_device_pin, checkin_rules and
-- record_checkin stay service-role only (edge functions, SQL editor).
