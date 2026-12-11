-- Deleting a deactivated person: admins of the same org only, never someone active, everything
-- of theirs goes and nobody else's does.
begin;
select no_plan();

create function pg_temp.login(p_email text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', (select id from auth.users where email = p_email), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

select public.setup_client(p_customer_id => 'H-8201', p_business => 'Delete Test', p_shop => 'Main',
  p_owner_email => 'del-owner@test.local', p_owner_name => 'Owner',
  p_lat => 23.258647, p_lng => 77.402467, p_opens => '00:00', p_closes => '23:59');
select public.setup_client(p_customer_id => 'H-8202', p_business => 'Other Shop', p_shop => 'Main',
  p_owner_email => 'del-other@test.local', p_owner_name => 'Other',
  p_lat => 23.258647, p_lng => 77.402467, p_opens => '00:00', p_closes => '23:59');
create temp table ids as select o.id as org, s.id as shop from public.orgs o join public.shops s on s.org_id = o.id
  where o.customer_id = 'H-8201';
grant select on ids to authenticated;

insert into auth.users (id, email) values
  ('ea000000-0000-0000-0000-00000000000a', 'del-x@staff.invalid'),
  ('ea000000-0000-0000-0000-00000000000b', 'del-y@staff.invalid');
insert into public.profiles (id, full_name) values
  ('ea000000-0000-0000-0000-00000000000a', 'X'), ('ea000000-0000-0000-0000-00000000000b', 'Y');
insert into public.employees (id, org_id, shop_id, user_id, name, join_date)
select v.id::uuid, org, shop, v.uid::uuid, v.name, date '2026-01-01'
from ids, (values ('ea100000-0000-0000-0000-00000000000a', 'ea000000-0000-0000-0000-00000000000a', 'X'),
                  ('ea100000-0000-0000-0000-00000000000b', 'ea000000-0000-0000-0000-00000000000b', 'Y')) v(id, uid, name);
insert into public.memberships (org_id, user_id, role)
select org, u, 'employee' from ids, unnest(array['ea000000-0000-0000-0000-00000000000a',
  'ea000000-0000-0000-0000-00000000000b']::uuid[]) u;
insert into public.employee_salaries (org_id, employee_id, monthly_paise, effective_from)
select org, e, 1500000, '2026-01-01' from ids, unnest(array['ea100000-0000-0000-0000-00000000000a',
  'ea100000-0000-0000-0000-00000000000b']::uuid[]) e;
insert into public.day_status (org_id, employee_id, day, status)
select org, e, date '2026-11-24', 'present' from ids, unnest(array['ea100000-0000-0000-0000-00000000000a',
  'ea100000-0000-0000-0000-00000000000b']::uuid[]) e;
insert into public.checkins (org_id, employee_id, day, in_at)
select org, 'ea100000-0000-0000-0000-00000000000a', date '2026-11-24', timestamptz '2026-11-24 07:00Z' from ids;

select pg_temp.login('del-owner@test.local');
select public.record_advance('ea100000-0000-0000-0000-00000000000a', 50000, date '2026-11-20', 'cash', null);
select public.record_payout('ea100000-0000-0000-0000-00000000000a', date '2026-11-01', 900000, date '2026-12-01', 'cash', null);
select throws_ok($$select public.delete_employee('ea100000-0000-0000-0000-00000000000a')$$,
  'P0001', 'Deactivate X first, then delete.', 'someone active cannot be deleted');
select lives_ok($$select public.set_employee_active('ea100000-0000-0000-0000-00000000000a', false)$$, 'deactivated');
reset role;

-- Not allowed
select pg_temp.login('del-x@staff.invalid');
select throws_ok($$select public.delete_employee('ea100000-0000-0000-0000-00000000000a')$$, '42501', null, 'not by the employee');
reset role;
select pg_temp.login('del-other@test.local');
select throws_ok($$select public.delete_employee('ea100000-0000-0000-0000-00000000000a')$$, '42501', null, 'not by another shop''s owner');
reset role;
set local role anon;
select throws_ok($$select public.delete_employee('ea100000-0000-0000-0000-00000000000a')$$, '42501', null, 'not signed out');
reset role;

-- Staff management: locked when the subscription has ended
update public.orgs set grace_days = 0 where customer_id = 'H-8201';
insert into public.subscription_periods (org_id, starts_on, ends_on) select org, current_date - 60, current_date - 30 from ids;
select pg_temp.login('del-owner@test.local');
select throws_ok($$select public.delete_employee('ea100000-0000-0000-0000-00000000000a')$$, '42501', null, 'locked subscription: refused');
reset role;
select is((select count(*) from public.payouts where employee_id = 'ea100000-0000-0000-0000-00000000000a'), 1::bigint,
  'a refused delete removes nothing');
delete from public.subscription_periods where org_id = (select org from ids);

select pg_temp.login('del-owner@test.local');
select lives_ok($$select public.delete_employee('ea100000-0000-0000-0000-00000000000a')$$, 'the owner deletes');
reset role;
select is((select count(*) from public.employees where id = 'ea100000-0000-0000-0000-00000000000a')
  + (select count(*) from public.employee_salaries where employee_id = 'ea100000-0000-0000-0000-00000000000a')
  + (select count(*) from public.day_status where employee_id = 'ea100000-0000-0000-0000-00000000000a')
  + (select count(*) from public.checkins where employee_id = 'ea100000-0000-0000-0000-00000000000a')
  + (select count(*) from public.advances where employee_id = 'ea100000-0000-0000-0000-00000000000a')
  + (select count(*) from public.payouts where employee_id = 'ea100000-0000-0000-0000-00000000000a')
  + (select count(*) from auth.users where id = 'ea000000-0000-0000-0000-00000000000a')
  + (select count(*) from public.memberships where user_id = 'ea000000-0000-0000-0000-00000000000a'), 0::bigint,
  'all their records and their login are gone');
select is((select count(*) from public.day_status where employee_id = 'ea100000-0000-0000-0000-00000000000b')
  + (select count(*) from public.employee_salaries where employee_id = 'ea100000-0000-0000-0000-00000000000b')
  + (select count(*) from auth.users where id = 'ea000000-0000-0000-0000-00000000000b'), 3::bigint, 'the other person is untouched');
select is((select details ->> 'payouts_paise' from public.audit_log where action = 'employee.delete'
  and employee_id = 'ea100000-0000-0000-0000-00000000000a'), '900000', 'the audit log says what was deleted');

select * from finish();
rollback;
