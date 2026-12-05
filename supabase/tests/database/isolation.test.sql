-- Tenant and employee isolation (HAZRI_SPEC §10): org A can't touch org B; employee X can't
-- read employee Y's check-ins, pay, advances or profile; an employee can't change their own
-- status, salary or check-in time. Each block runs as a real authenticated user.
begin;
select no_plan();

create function pg_temp.login(p_email text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', (select id from auth.users where email = p_email), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

-- Fixtures ------------------------------------------------------------------------------------
select lives_ok($$
  select public.setup_client(
    p_customer_id => 'H-9001', p_business => 'Shop A', p_shop => 'A Main',
    p_owner_email => 'owner-a@test.local', p_owner_name => 'Owner A',
    p_admins => '[{"email":"admin-a@test.local","name":"Admin A"}]',
    p_lat => 23.258647, p_lng => 77.402467, p_opens => '12:30', p_closes => '21:45')
$$, 'setup_client creates a client');
select lives_ok($$
  select public.setup_client(
    p_customer_id => 'H-9002', p_business => 'Shop B', p_shop => 'B Main',
    p_owner_email => 'owner-b@test.local', p_owner_name => 'Owner B',
    p_lat => 23.2, p_lng => 77.4, p_opens => '10:00', p_closes => '19:00')
$$, 'running it again for a new client just works');
select throws_ok($$
  select public.setup_client(
    p_customer_id => 'H-9001', p_business => 'Again', p_shop => 'X',
    p_owner_email => 'x@test.local', p_owner_name => 'X',
    p_lat => 1, p_lng => 1, p_opens => '10:00', p_closes => '19:00')
$$, 'P0001', 'Customer H-9001 already exists', 'a customer ID is used once');

insert into auth.users (id, email) values
  ('e0000000-0000-0000-0000-00000000000a', 'x@staff.invalid'),
  ('e0000000-0000-0000-0000-00000000000b', 'y@staff.invalid');
insert into public.profiles (id, full_name) values
  ('e0000000-0000-0000-0000-00000000000a', 'Xavier'),
  ('e0000000-0000-0000-0000-00000000000b', 'Yash');

insert into public.employees (id, org_id, shop_id, user_id, name, join_date)
select v.id, s.org_id, s.id, v.user_id, v.name, date '2026-01-01'
from (values
  ('ee000000-0000-0000-0000-00000000000a'::uuid, 'e0000000-0000-0000-0000-00000000000a'::uuid, 'Xavier'),
  ('ee000000-0000-0000-0000-00000000000b'::uuid, 'e0000000-0000-0000-0000-00000000000b'::uuid, 'Yash'))
  v (id, user_id, name)
cross join public.shops s where s.name = 'A Main';
insert into public.employees (id, org_id, shop_id, name, join_date)
select 'ee000000-0000-0000-0000-0000000000b1', org_id, id, 'Bina', date '2026-01-01'
from public.shops where name = 'B Main';

insert into public.memberships (org_id, user_id, role)
select org_id, user_id, 'employee' from public.employees where id::text like 'ee000000%' and user_id is not null;
update public.employees set created_at = timestamptz '2026-01-01 00:00Z' where id::text like 'ee000000%';

insert into public.employee_salaries (org_id, employee_id, monthly_paise, effective_from)
select org_id, id, 1500000, date '2000-01-01' from public.employees where id::text like 'ee000000%';
insert into public.checkins (org_id, employee_id, day, in_at, late)
select org_id, id, date '2026-12-01', timestamptz '2026-12-01 07:00Z', false from public.employees where id::text like 'ee000000%';
insert into public.day_status (org_id, employee_id, day, status)
select org_id, id, date '2026-12-01', 'present' from public.employees where id::text like 'ee000000%';
insert into public.advances (org_id, employee_id, amount_paise, day)
select org_id, id, 200000, date '2026-12-02' from public.employees where id::text like 'ee000000%';
insert into public.payouts (org_id, employee_id, for_month, amount_paise, day)
select org_id, id, date '2026-11-01', 100000, date '2026-12-01' from public.employees where id::text like 'ee000000%';
insert into public.employee_pins (employee_id, org_id, pin_hash)
select id, org_id, extensions.crypt('1234', extensions.gen_salt('bf')) from public.employees where id::text like 'ee000000%';

-- RLS is on everywhere -------------------------------------------------------------------------
select ok(c.relrowsecurity, format('RLS enabled on %s', c.relname))
from pg_class c
where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
order by c.relname;

-- Anonymous ------------------------------------------------------------------------------------
set local role anon;
select throws_ok('select * from public.employees', '42501', null, 'anon cannot read employees');
select throws_ok('select * from public.checkins', '42501', null, 'anon cannot read check-ins');
select throws_ok($$select public.live_status(gen_random_uuid())$$, '42501', null,
  'anon cannot call admin functions');
reset role;

-- Owner A: sees org A only ---------------------------------------------------------------------
select pg_temp.login('owner-a@test.local');
select results_eq('select customer_id from public.orgs', $$values ('H-9001')$$, 'owner A sees only org A');
select is((select count(*) from public.employees), 2::bigint, 'owner A sees A''s two employees, not B''s');
select is((select count(*) from public.checkins), 2::bigint, 'owner A sees only A''s check-ins');
select is((select count(*) from public.advances), 2::bigint, 'owner A sees only A''s advances');
select throws_ok(
  $$select public.add_employees((select id from public.shops where name = 'B Main'),
    '[{"name":"Sneaky","monthly_paise":100}]')$$,
  '42501', null, 'owner A cannot add staff to org B');
select throws_ok(
  $$select public.mark_day('ee000000-0000-0000-0000-0000000000b1', date '2026-12-01', 'absent', false, null)$$,
  '42501', null, 'owner A cannot mark B''s employee');
select throws_ok(
  $$select public.live_status((select id from public.orgs where customer_id = 'H-9002'))$$,
  '42501', null, 'owner A cannot see B''s live view');
select lives_ok(
  $$select public.mark_day('ee000000-0000-0000-0000-00000000000a', date '2026-12-01', 'present', true, 'left at 5')$$,
  'owner A can mark a half day for their own employee');
select is((select count(*) from public.audit_log where action = 'day.mark'), 1::bigint,
  'the half day is audited');
reset role;

-- Admin A ---------------------------------------------------------------------------------------
select pg_temp.login('admin-a@test.local');
select is(jsonb_array_length(public.add_employees((select id from public.shops where name = 'A Main'),
  '[{"name":"Zoya","phone":"9876543210","monthly_paise":1200000,"join_date":"2026-12-05","opening_advance_paise":50000},
    {"name":"Raju","monthly_paise":1000000}]')), 2, 'admin A quick-adds two people and gets two codes');
select is((select count(*) from public.join_codes where used_at is null), 2::bigint,
  'each new person has one live join code');
select is((select amount_paise from public.advances a join public.employees e on e.id = a.employee_id
  where e.name = 'Zoya'), 50000, 'the opening advance is recorded');
select lives_ok($$select public.correct_checkin('ee000000-0000-0000-0000-00000000000b',
  date '2026-12-03', '12:50', null, 'forgot phone')$$, 'admin A corrects a check-in time');
select is((select status::text from public.day_status
  where employee_id = 'ee000000-0000-0000-0000-00000000000b' and day = '2026-12-03'), 'late',
  'a 12:50 check-in is late (opens 12:30, grace 5)');
select lives_ok($$select public.correct_checkin('ee000000-0000-0000-0000-00000000000b',
  date '2026-12-04', '12:35', null, 'on time')$$, 'a check-in at exactly opening + grace');
select is((select status::text from public.day_status
  where employee_id = 'ee000000-0000-0000-0000-00000000000b' and day = '2026-12-04'), 'present',
  '12:35 is on time');
reset role;

-- Employee X: only their own rows ---------------------------------------------------------------
select pg_temp.login('x@staff.invalid');
select results_eq('select name from public.employees', $$values ('Xavier')$$,
  'X sees only their own employee row');
select results_eq('select employee_id from public.checkins',
  $$values ('ee000000-0000-0000-0000-00000000000a'::uuid)$$, 'X sees only their own check-ins');
select results_eq('select employee_id from public.day_status',
  $$values ('ee000000-0000-0000-0000-00000000000a'::uuid)$$, 'X sees only their own day status');
select is((select count(*) from public.advances), 1::bigint, 'X sees only their own advance');
select is((select count(*) from public.payouts), 1::bigint, 'X sees only their own payout');
select is((select count(*) from public.employee_salaries), 1::bigint, 'X sees only their own salary');
select results_eq('select full_name from public.profiles', $$values ('Xavier')$$,
  'X sees only their own profile');
select is((select count(*) from public.memberships), 1::bigint, 'X sees only their own membership');
select is((select count(*) from public.audit_log), 0::bigint, 'X cannot read the audit log');
select is((select count(*) from public.join_codes), 0::bigint, 'X cannot read join codes');
select throws_ok('select * from public.employee_pins', '42501', null, 'X cannot read PIN hashes');
select throws_ok('select secret_hash from public.devices', '42501', null,
  'X cannot read device secrets');
select is((select count(*) from public.shop_rules), 1::bigint, 'X can read their shop''s timings');

-- ...and cannot change their own status, salary or times
select throws_ok($$update public.day_status set status = 'present', half_day = false$$,
  '42501', null, 'X cannot change their own day status');
select throws_ok($$insert into public.day_status (org_id, employee_id, day, status)
  select org_id, id, date '2026-12-02', 'present' from public.employees$$,
  '42501', null, 'X cannot add a day status');
select throws_ok($$update public.employee_salaries set monthly_paise = 9999999$$,
  '42501', null, 'X cannot change their salary');
select throws_ok($$update public.checkins set in_at = in_at - interval '1 hour'$$,
  '42501', null, 'X cannot change their check-in time');
select throws_ok($$delete from public.advances$$, '42501', null, 'X cannot delete their advance');
select throws_ok(
  $$select public.mark_day('ee000000-0000-0000-0000-00000000000a', date '2026-12-01', 'present', false, null)$$,
  '42501', null, 'X cannot mark their own day');
select throws_ok(
  $$select public.correct_checkin('ee000000-0000-0000-0000-00000000000a', date '2026-12-01', '10:00', null, 'me')$$,
  '42501', null, 'X cannot correct their own check-in');
select throws_ok(
  $$select public.update_employee('ee000000-0000-0000-0000-00000000000a', 'X', null, date '2026-01-01', 9999999)$$,
  '42501', null, 'X cannot raise their own salary');
select throws_ok(
  $$select public.record_checkin('ee000000-0000-0000-0000-00000000000a', null, 0, 5)$$,
  '42501', null, 'X cannot record a check-in without the check-in function');
select throws_ok($$select public.live_status((select org_id from public.employees limit 1))$$,
  '42501', null, 'X cannot see the live view');
reset role;

-- Employee Y cannot see X -------------------------------------------------------------------------
select pg_temp.login('y@staff.invalid');
select is((select count(*) from public.checkins where employee_id = 'ee000000-0000-0000-0000-00000000000a'),
  0::bigint, 'Y cannot read X''s check-ins');
select is((select count(*) from public.advances where employee_id = 'ee000000-0000-0000-0000-00000000000a'),
  0::bigint, 'Y cannot read X''s advances');
select is((select count(*) from public.employee_salaries where employee_id = 'ee000000-0000-0000-0000-00000000000a'),
  0::bigint, 'Y cannot read X''s salary');
select is((select count(*) from public.profiles where full_name = 'Xavier'), 0::bigint,
  'Y cannot read X''s profile');
reset role;

-- Join code → PIN → device; PIN lock (service role, as the edge functions call them) ------------
set local role service_role;
create temp table codes as
  select private.new_join_code('ee000000-0000-0000-0000-00000000000b') as c;
select ok(public.join_code_lookup((select c ->> 'code' from codes)) is not null, 'a fresh code is found');
select ok(public.join_code_lookup('WRONG123') is null, 'a wrong code is not');
create temp table bound as select public.redeem_join_code((select c ->> 'code' from codes), '4321',
  repeat('ab', 32), 'Test phone', 'e0000000-0000-0000-0000-00000000000b') as r;
select is((select r ->> 'ok' from bound), 'true', 'redeeming binds the phone');
select ok(public.join_code_lookup((select c ->> 'code' from codes)) is null, 'a code works once');
select is((public.verify_device_pin((select (r ->> 'device_id')::uuid from bound), repeat('ab', 32), '4321')) ->> 'ok',
  'true', 'the bound phone and PIN sign in');
select is((public.verify_device_pin((select (r ->> 'device_id')::uuid from bound), repeat('cd', 32), '4321')) ->> 'reason',
  'device', 'another phone (wrong secret) cannot');
select is((public.verify_device_pin((select (r ->> 'device_id')::uuid from bound), repeat('ab', 32), '0000')) ->> 'reason',
  'wrong_pin', 'wrong PIN 1');
select public.verify_device_pin((select (r ->> 'device_id')::uuid from bound), repeat('ab', 32), '0000')
  from generate_series(1, 3);
select is((public.verify_device_pin((select (r ->> 'device_id')::uuid from bound), repeat('ab', 32), '0000')) ->> 'reason',
  'locked', 'the 5th wrong PIN locks');
select is((public.verify_device_pin((select (r ->> 'device_id')::uuid from bound), repeat('ab', 32), '4321')) ->> 'reason',
  'locked', 'even the right PIN is refused once locked');
reset role;

-- Closing job: auto check-out and Absent for a past working day -----------------------------------
insert into public.checkins (org_id, employee_id, day, in_at)
select org_id, id, date '2026-11-24', timestamptz '2026-11-24 07:00Z'
from public.employees where id = 'ee000000-0000-0000-0000-00000000000a';
select private.close_shop_day(id, date '2026-11-24') from public.shops where name = 'A Main';
select is((select out_at from public.checkins where employee_id = 'ee000000-0000-0000-0000-00000000000a'
  and day = '2026-11-24'), timestamptz '2026-11-24 21:45+05:30', 'auto check-out at closing time');
select is((select status::text from public.day_status where employee_id = 'ee000000-0000-0000-0000-00000000000b'
  and day = '2026-11-24'), 'absent', 'no check-in on a working day → Absent');
select is((select count(*) from public.day_status where employee_id = 'ee000000-0000-0000-0000-00000000000a'
  and day = '2026-11-24'), 0::bigint, 'someone who checked in is not marked absent');
select private.close_shop_day(id, date '2026-11-29') from public.shops where name = 'A Main';
select is((select count(*) from public.day_status d join public.employees e on e.id = d.employee_id
  where e.name in ('Zoya', 'Raju') and d.status = 'absent'), 0::bigint,
  'people added today are never marked absent for earlier days');
select is((select count(*) from public.day_status where day = '2026-11-29'), 0::bigint,
  'nobody is absent on the weekly off (Sunday)');

select * from finish();
rollback;
