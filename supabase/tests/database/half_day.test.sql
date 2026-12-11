-- Half day from Live: checks the person out now and marks the day half day. Admins of the same
-- org only; locked with the subscription, like everything else the admin does.
begin;
select no_plan();

create function pg_temp.login(p_email text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', (select id from auth.users where email = p_email), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

select public.setup_client(p_customer_id => 'H-8101', p_business => 'Half Day Test', p_shop => 'Main',
  p_owner_email => 'hd-owner@test.local', p_owner_name => 'Owner',
  p_lat => 23.258647, p_lng => 77.402467, p_opens => '00:00', p_closes => '23:59');
select public.setup_client(p_customer_id => 'H-8102', p_business => 'Other Shop', p_shop => 'Main',
  p_owner_email => 'hd-other@test.local', p_owner_name => 'Other',
  p_lat => 23.258647, p_lng => 77.402467, p_opens => '00:00', p_closes => '23:59');
create temp table ids as select o.id as org, s.id as shop from public.orgs o join public.shops s on s.org_id = o.id
  where o.customer_id = 'H-8101';
grant select on ids to authenticated, service_role;

-- Two staff: X checked in late and still in; Y not checked in.
insert into auth.users (id, email) values
  ('e9000000-0000-0000-0000-00000000000a', 'hd-x@staff.invalid'),
  ('e9000000-0000-0000-0000-00000000000b', 'hd-y@staff.invalid');
insert into public.profiles (id, full_name) values
  ('e9000000-0000-0000-0000-00000000000a', 'X'), ('e9000000-0000-0000-0000-00000000000b', 'Y');
insert into public.employees (id, org_id, shop_id, user_id, name, join_date, created_at)
select v.id::uuid, org, shop, v.uid::uuid, v.name, date '2026-01-01', timestamptz '2026-01-01Z'
from ids, (values ('e9100000-0000-0000-0000-00000000000a', 'e9000000-0000-0000-0000-00000000000a', 'X'),
                  ('e9100000-0000-0000-0000-00000000000b', 'e9000000-0000-0000-0000-00000000000b', 'Y')) v(id, uid, name);
insert into public.memberships (org_id, user_id, role)
select org, u, 'employee' from ids, unnest(array['e9000000-0000-0000-0000-00000000000a',
  'e9000000-0000-0000-0000-00000000000b']::uuid[]) u;
insert into public.checkins (org_id, employee_id, day, in_at, late)
select org, 'e9100000-0000-0000-0000-00000000000a', private.today(), now() - interval '3 hours', true from ids;
insert into public.day_status (org_id, employee_id, day, status)
select org, 'e9100000-0000-0000-0000-00000000000a', private.today(), 'late' from ids;

-- Locked subscription: refused, and nothing changes. Then the owner renews.
select public.hq_save_period(jsonb_build_object('orgId', (select org from ids),
  'startsOn', current_date - 60, 'endsOn', current_date - 30));
update public.orgs set grace_days = 0 where customer_id = 'H-8101';
select is(private.subscription_state((select org from ids)) ->> 'state', 'locked', 'subscription is locked');
select pg_temp.login('hd-owner@test.local');
select throws_ok($$select public.half_day_checkout('e9100000-0000-0000-0000-00000000000a', null)$$,
  '42501', null, 'locked: half day is refused');
reset role;
select ok((select out_at is null from public.checkins where employee_id = 'e9100000-0000-0000-0000-00000000000a' and day = private.today()),
  'a refused half day does not check the person out');
delete from public.subscription_periods where org_id = (select org from ids);

-- Not allowed: the employee, another org's owner
select pg_temp.login('hd-x@staff.invalid');
select throws_ok($$select public.half_day_checkout('e9100000-0000-0000-0000-00000000000a', null)$$,
  '42501', null, 'an employee cannot mark their own half day');
reset role;
select pg_temp.login('hd-other@test.local');
select throws_ok($$select public.half_day_checkout('e9100000-0000-0000-0000-00000000000a', null)$$,
  '42501', null, 'another org''s owner cannot');
reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;
select throws_ok($$select public.half_day_checkout('e9100000-0000-0000-0000-00000000000a', null)$$,
  '42501', null, 'anon cannot');
reset role;

-- The owner: X is checked out now and marked half day, still late
select pg_temp.login('hd-owner@test.local');
select lives_ok($$select public.half_day_checkout('e9100000-0000-0000-0000-00000000000a', 'Went home sick')$$,
  'owner marks half day');
select throws_ok($$select public.half_day_checkout('e9100000-0000-0000-0000-00000000000b', null)$$,
  'P0001', null, 'not checked in today: refused with a clear message');
select is((select status from public.live_status((select org from ids))
  where employee_id = 'e9100000-0000-0000-0000-00000000000a'), 'half_day', 'Live shows Half day');
reset role;

select ok((select out_at is not null and out_kind = 'admin' and out_at <= now() and out_at >= in_at
  from public.checkins where employee_id = 'e9100000-0000-0000-0000-00000000000a' and day = private.today()),
  'checked out now by the admin');
select is((select (status::text, half_day, note) from public.day_status
  where employee_id = 'e9100000-0000-0000-0000-00000000000a' and day = private.today()),
  ('late'::text, true, 'Went home sick'::text), 'still late, now half day, with the note');

-- Running it again keeps the first out time
update public.checkins set out_at = now() - interval '1 hour'
  where employee_id = 'e9100000-0000-0000-0000-00000000000a' and day = private.today();
select pg_temp.login('hd-owner@test.local');
select public.half_day_checkout('e9100000-0000-0000-0000-00000000000a', null);
reset role;
select ok((select out_at < now() - interval '50 minutes' from public.checkins
  where employee_id = 'e9100000-0000-0000-0000-00000000000a' and day = private.today()),
  'already checked out: out time kept');
select is((select note from public.day_status
  where employee_id = 'e9100000-0000-0000-0000-00000000000a' and day = private.today()),
  'Went home sick', 'empty note keeps the earlier note');

-- Closing job leaves it alone (no second auto check-out)
select lives_ok($$select private.close_shop_day((select shop from ids), private.today())$$, 'closing job runs');
select is((select out_kind from public.checkins
  where employee_id = 'e9100000-0000-0000-0000-00000000000a' and day = private.today()), 'admin', 'out time is not replaced by auto');

select * from finish();
rollback;
