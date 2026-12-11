-- Subscription lock (HQ). No periods = active. Locked: every change an admin makes.
-- Never locked: check-in, auto check-out, employees reading their own data.
begin;
select no_plan();

create function pg_temp.login(p_email text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', (select id from auth.users where email = p_email), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

select public.setup_client(p_customer_id => 'H-8001', p_business => 'Lock Test', p_shop => 'Main',
  p_owner_email => 'lock-owner@test.local', p_owner_name => 'Owner',
  p_lat => 23.258647, p_lng => 77.402467, p_opens => '00:00', p_closes => '23:59');
create temp table ids as select o.id as org, s.id as shop from public.orgs o join public.shops s on s.org_id = o.id
  where o.customer_id = 'H-8001';
grant select on ids to authenticated, service_role;

insert into auth.users (id, email) values ('e8000000-0000-0000-0000-00000000000a', 'lock-emp@staff.invalid');
insert into public.profiles (id, full_name) values ('e8000000-0000-0000-0000-00000000000a', 'Emp');
insert into public.employees (id, org_id, shop_id, user_id, name, join_date, created_at)
select 'e8100000-0000-0000-0000-00000000000a', org, shop, 'e8000000-0000-0000-0000-00000000000a', 'Emp',
  date '2026-01-01', timestamptz '2026-01-01Z' from ids;
insert into public.memberships (org_id, user_id, role) select org, 'e8000000-0000-0000-0000-00000000000a', 'employee' from ids;
insert into public.employee_salaries (org_id, employee_id, monthly_paise, effective_from)
select org, 'e8100000-0000-0000-0000-00000000000a', 1500000, '2000-01-01' from ids;
insert into public.employee_pins (employee_id, org_id, pin_hash)
select 'e8100000-0000-0000-0000-00000000000a', org, extensions.crypt('1234', extensions.gen_salt('bf')) from ids;
insert into public.devices (id, org_id, employee_id, secret_hash)
select 'e8200000-0000-0000-0000-00000000000a', org, 'e8100000-0000-0000-0000-00000000000a',
  encode(extensions.digest(repeat('ab', 32), 'sha256'), 'hex') from ids;

-- No periods = active --------------------------------------------------------------------------
select is(private.subscription_state((select org from ids)) ->> 'state', 'none', 'no periods: state none');
select pg_temp.login('lock-owner@test.local');
select lives_ok($$select public.add_employees((select shop from ids), '[{"name":"A","monthly_paise":100000}]')$$,
  'an org with no periods is never locked');
reset role;

-- Periods: active, then grace, then locked -----------------------------------------------------
select public.hq_save_period(jsonb_build_object('orgId', (select org from ids),
  'startsOn', current_date - 60, 'endsOn', current_date - 3, 'amountPaise', 50000));
select is(private.subscription_state((select org from ids)) ->> 'state', 'grace', 'ended 3 days ago: grace');
select pg_temp.login('lock-owner@test.local');
select lives_ok($$select public.create_join_code('e8100000-0000-0000-0000-00000000000a')$$, 'grace still works');
reset role;
update public.orgs set grace_days = 0 where customer_id = 'H-8001';
select is(private.subscription_state((select org from ids)) ->> 'state', 'locked', 'past grace: locked');

-- LOCKED for the admin: staff management, settings, payroll -------------------------------------
select pg_temp.login('lock-owner@test.local');
select throws_ok($$select public.add_employees((select shop from ids), '[{"name":"B","monthly_paise":100000}]')$$,
  '42501', null, 'locked: add staff');
select throws_ok($$select public.update_employee('e8100000-0000-0000-0000-00000000000a', 'X', null, date '2026-01-01', 9)$$,
  '42501', null, 'locked: edit staff / salary');
select throws_ok($$select public.create_join_code('e8100000-0000-0000-0000-00000000000a')$$,
  '42501', null, 'locked: join codes');
select throws_ok($$select public.reset_pin('e8100000-0000-0000-0000-00000000000a')$$,
  '42501', null, 'locked: reset PIN');
select throws_ok($$select public.revoke_device('e8100000-0000-0000-0000-00000000000a')$$,
  '42501', null, 'locked: revoke device');
select throws_ok($$select public.set_employee_active('e8100000-0000-0000-0000-00000000000a', false)$$,
  '42501', null, 'locked: deactivate');
select throws_ok($$select public.save_rules((select shop from ids), current_date, '10:00', '20:00', 5, 23.2, 77.4, 50, 60, '{0}', 2, 10000, true)$$,
  '42501', null, 'locked: settings');
select throws_ok($$select public.add_holiday((select shop from ids), current_date + 10, 'Diwali')$$,
  '42501', null, 'locked: holidays');
select throws_ok($$select public.record_advance('e8100000-0000-0000-0000-00000000000a', 100, current_date, 'cash', null)$$,
  '42501', null, 'locked: advances');
select throws_ok($$select public.record_payout('e8100000-0000-0000-0000-00000000000a', current_date, 100, current_date, 'cash', null)$$,
  '42501', null, 'locked: payouts');
-- Attendance too (owner decision, 11 Dec 2026). The app shows only "Subscription ended".
select throws_ok($$select public.mark_day('e8100000-0000-0000-0000-00000000000a', current_date - 2, 'present', true, 'left early')$$,
  '42501', 'Your Hazri subscription has ended. Staff can still check in. Call Hazri support to renew.', 'locked: marking a half day');
select throws_ok($$select public.mark_day('e8100000-0000-0000-0000-00000000000a', current_date - 3, 'leave', false, null)$$,
  '42501', null, 'locked: marking leave');
select throws_ok($$select public.correct_checkin('e8100000-0000-0000-0000-00000000000a', current_date - 4, '12:40', '21:45', 'forgot phone')$$,
  '42501', null, 'locked: correcting a check-in time');
select is(public.my_subscription((select org from ids)) ->> 'state', 'locked', 'the app can ask and is told it is locked');

select lives_ok($$select * from public.live_status((select org from ids))$$, 'reading Live is not refused by the database');
select ok((select count(*) from public.employees) > 0, 'reading staff is not refused: nothing is lost');
reset role;

-- NEVER locked: check-in (service role, as the check-in function), employee reads, cron ----------
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select is((public.verify_device_pin('e8200000-0000-0000-0000-00000000000a', repeat('ab', 32), '1234')) ->> 'ok', 'true',
  'never locked: PIN check on the bound phone');
select is((public.record_checkin('e8100000-0000-0000-0000-00000000000a', 'e8200000-0000-0000-0000-00000000000a', 5, 10)) ->> 'ok',
  'true', 'never locked: check-in');
reset role;
select pg_temp.login('lock-emp@staff.invalid');
select is((select count(*) from public.checkins), 1::bigint, 'never locked: employee sees their own check-in');
select is((select count(*) from public.employee_salaries), 1::bigint, 'never locked: employee sees their own pay data');
reset role;
-- As the cron job: nobody is signed in
select set_config('request.jwt.claims', '', true);
update public.checkins set day = day - 1, in_at = in_at - interval '1 day'
  where employee_id = 'e8100000-0000-0000-0000-00000000000a' and day = private.today();
select lives_ok($$select private.close_shop_day((select shop from ids), private.today() - 1)$$,
  'never locked: auto check-out / closing job');
select ok((select out_at is not null from public.checkins where employee_id = 'e8100000-0000-0000-0000-00000000000a' and day = private.today() - 1),
  'auto check-out still happened');

-- HQ (service role) can always fix data; owners can't call hq_* ---------------------------------
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select lives_ok($$select public.hq_update_client(jsonb_build_object('id', (select org from ids), 'employeeLimit', 2))$$,
  'HQ edits a locked client');
reset role;
select pg_temp.login('lock-owner@test.local');
select throws_ok($$select public.hq_list_clients()$$, '42501', null, 'owners cannot call hq_*');
select throws_ok($$select public.hq_save_period('{}')$$, '42501', null, 'owners cannot change periods');
select throws_ok($$insert into public.subscription_periods (org_id, starts_on, ends_on) select org, current_date, current_date from ids$$,
  '42501', null, 'owners cannot add periods directly');
reset role;

-- Employee limit ---------------------------------------------------------------------------------
delete from public.subscription_periods;
select pg_temp.login('lock-owner@test.local');
select throws_ok($$select public.add_employees((select shop from ids), '[{"name":"C","monthly_paise":100000}]')$$,
  'P0001', 'Your plan allows 2 staff. Call Hazri support to add more.', 'employee limit is enforced');
reset role;
select is(public.hq_next_customer_id(), 'H-8002', 'next customer ID follows the highest');

select * from finish();
rollback;
