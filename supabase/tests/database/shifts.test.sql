-- Shifts: late is measured from the person's own shift start (plus grace) when they have one,
-- from the shop's opening time when they don't; only an admin sets a shift; Counter gets it.
begin;
select plan(9);

create function pg_temp.login(p_email text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', (select id from auth.users where email = p_email), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

select public.setup_client(
  p_customer_id => 'H-9101', p_business => 'Shift Cafe', p_shop => 'Main',
  p_owner_email => 'owner-s@test.local', p_owner_name => 'Owner S',
  p_lat => 23.2, p_lng => 77.4, p_opens => '10:00', p_closes => '19:00');
-- The shop is open all day and has no weekly off, so the test runs at any hour.
update public.shop_rules set opens = '00:00', closes = '23:59', grace_min = 10, early_min = 0, weekly_off = '{}';

insert into public.employees (id, org_id, shop_id, name, join_date)
select v.id, s.org_id, s.id, v.name, date '2026-01-01'
from (values ('5e000000-0000-0000-0000-000000000001'::uuid, 'Later Shift'),
             ('5e000000-0000-0000-0000-000000000002'::uuid, 'Early Shift'),
             ('5e000000-0000-0000-0000-000000000003'::uuid, 'No Shift')) v (id, name)
cross join public.shops s where s.name = 'Main';

-- A shift that starts later than now (within the day), and one that started two hours ago.
select pg_temp.login('owner-s@test.local');
select lives_ok(format($$select public.set_employee_shift('5e000000-0000-0000-0000-000000000001', %L::time, '23:00')$$,
  least((now() at time zone 'Asia/Kolkata')::time + interval '1 hour', time '23:58')),
  'the owner sets a shift');
select lives_ok(format($$select public.set_employee_shift('5e000000-0000-0000-0000-000000000002', %L::time)$$,
  greatest((now() at time zone 'Asia/Kolkata')::time - interval '2 hours', time '00:00')),
  'a shift with no end');
reset role;

insert into auth.users (id, email) values ('5e000000-0000-0000-0000-0000000000aa', 'emp@staff.invalid');
insert into public.profiles (id, full_name) values ('5e000000-0000-0000-0000-0000000000aa', 'No Shift');
update public.employees set user_id = '5e000000-0000-0000-0000-0000000000aa' where id = '5e000000-0000-0000-0000-000000000003';
insert into public.memberships (org_id, user_id, role)
select org_id, user_id, 'employee' from public.employees where id = '5e000000-0000-0000-0000-000000000003';
select pg_temp.login('emp@staff.invalid');
select throws_ok($$select public.set_employee_shift('5e000000-0000-0000-0000-000000000003', '09:00')$$,
  null, null, 'staff can''t set a shift');
reset role;

select is((public.record_checkin('5e000000-0000-0000-0000-000000000001', null, 5, 10) ->> 'late')::boolean, false,
  'checking in before their shift starts is not late, though the shop opened long ago');
select is((select status::text from public.day_status where employee_id = '5e000000-0000-0000-0000-000000000001'), 'present',
  'and the day is Present');
select is((public.record_checkin('5e000000-0000-0000-0000-000000000002', null, 5, 10) ->> 'late')::boolean,
  (now() at time zone 'Asia/Kolkata')::time >= time '00:10' + interval '2 hours',
  'two hours after their shift started is late');
select is((public.record_checkin('5e000000-0000-0000-0000-000000000003', null, 5, 10) ->> 'late')::boolean,
  (now() at time zone 'Asia/Kolkata')::time > time '00:10',
  'with no shift, the shop''s opening time is used');

select ok(pg_get_functiondef('public.integration_attendance(text,date,date)'::regprocedure) like '%shiftStart%',
  'Counter gets each person''s shift');
select is((select to_char(shift_start, 'HH24:MI') is not null and shift_end = '23:00'
           from public.employees where id = '5e000000-0000-0000-0000-000000000001'), true,
  'the shift is stored');

select * from finish();
rollback;
