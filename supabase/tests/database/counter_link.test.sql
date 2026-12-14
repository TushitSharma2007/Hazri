-- Counter link: phone check-out, more shops, and the integration key (only its own business,
-- only the server reads attendance with it).
begin;
select no_plan();

create function pg_temp.login(p_email text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', (select id from auth.users where email = p_email), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

select public.setup_client(p_customer_id => 'H-8201', p_business => 'Link Test', p_shop => '10 No.',
  p_owner_email => 'cl-owner@test.local', p_owner_name => 'Owner',
  p_lat => 23.258647, p_lng => 77.402467, p_opens => '00:00', p_closes => '23:59');
select public.setup_client(p_customer_id => 'H-8202', p_business => 'Other Business', p_shop => 'Main',
  p_owner_email => 'cl-other@test.local', p_owner_name => 'Other',
  p_lat => 23.258647, p_lng => 77.402467, p_opens => '00:00', p_closes => '23:59');
create temp table ids as select o.id as org, s.id as shop from public.orgs o join public.shops s on s.org_id = o.id
  where o.customer_id = 'H-8201';
create temp table other as select o.id as org from public.orgs o where o.customer_id = 'H-8202';
create temp table keys (owner text, key text);
grant select on ids, other to authenticated, service_role;
grant all on keys to authenticated, service_role;

insert into auth.users (id, email) values ('ea000000-0000-0000-0000-00000000000a', 'cl-x@staff.invalid');
insert into public.profiles (id, full_name) values ('ea000000-0000-0000-0000-00000000000a', 'Pooja');
insert into public.employees (id, org_id, shop_id, user_id, name, join_date, created_at)
select 'ea100000-0000-0000-0000-00000000000a', org, shop, 'ea000000-0000-0000-0000-00000000000a', 'Pooja',
  date '2026-01-01', timestamptz '2026-01-01Z' from ids;
insert into public.memberships (org_id, user_id, role)
select org, 'ea000000-0000-0000-0000-00000000000a', 'employee' from ids;

-- Check-out from the phone (the edge function calls this as the server).
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select is(public.record_checkout('ea100000-0000-0000-0000-00000000000a') ->> 'reason', 'not_in',
  'no check-out before checking in');
reset role;
insert into public.checkins (org_id, employee_id, day, in_at)
select org, 'ea100000-0000-0000-0000-00000000000a', private.today(), now() - interval '90 minutes' from ids;
insert into public.day_status (org_id, employee_id, day, status)
select org, 'ea100000-0000-0000-0000-00000000000a', private.today(), 'present' from ids;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select is((public.record_checkout('ea100000-0000-0000-0000-00000000000a') ->> 'minutes')::int, 90,
  'checks out with 90 minutes worked');
select is((select out_kind from public.checkins where employee_id = 'ea100000-0000-0000-0000-00000000000a'),
  'self', 'marked as their own check-out');
select is(public.record_checkout('ea100000-0000-0000-0000-00000000000a') ->> 'reason', 'already_out',
  'only once a day');
reset role;
select pg_temp.login('cl-x@staff.invalid');
select throws_ok($$select public.record_checkout('ea100000-0000-0000-0000-00000000000a')$$, '42501', null,
  'staff can''t call it directly, only through the check-in function');
reset role;

-- More shops.
select pg_temp.login('cl-owner@test.local');
select lives_ok($$select public.add_shop((select org from ids), 'JK Kolar', (select shop from ids))$$,
  'the owner adds a second shop');
select is((select count(*)::int from public.shop_rules r join public.shops s on s.id = r.shop_id
  where s.name = 'JK Kolar'), 1, 'it starts with the first shop''s timings');
select throws_ok($$select public.add_shop((select org from ids), 'jk kolar', (select shop from ids))$$,
  '23505', null, 'no two shops with one name');
select lives_ok($$select public.set_employee_shop('ea100000-0000-0000-0000-00000000000a',
  (select id from public.shops where name = 'JK Kolar'))$$, 'Pooja moves to JK Kolar');
reset role;
create temp table other_shop as select s.id from public.shops s join other o on o.org = s.org_id;
grant select on other_shop to authenticated;
select pg_temp.login('cl-owner@test.local');
select throws_ok($$select public.set_employee_shop('ea100000-0000-0000-0000-00000000000a',
  (select id from other_shop))$$, '22023', null, 'not to another business''s shop');

-- The key.
insert into keys select 'a', public.create_integration_key((select org from ids));
select ok((select key from keys where owner = 'a') like 'hzk_%', 'the key is shown once');
select is((select count(*)::int from public.integration_keys), 1, 'the owner sees their key (its hint)');
select throws_ok($$select key_hash from public.integration_keys$$, '42501', null, 'never its hash');
select throws_ok($$select public.integration_attendance((select key from keys), private.today(), private.today())$$,
  '42501', null, 'a signed-in user cannot read with a key');
reset role;
select pg_temp.login('cl-other@test.local');
select throws_ok($$select public.create_integration_key((select org from ids))$$, '42501', null,
  'another business cannot make a key for this one');
reset role;

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select is(public.integration_attendance((select key from keys), private.today() - 1, private.today())
  -> 'org' ->> 'name', 'Link Test', 'the key reads its own business');
select is(jsonb_array_length(public.integration_attendance((select key from keys), private.today() - 1,
  private.today()) -> 'shops'), 2, 'with both shops');
select is((public.integration_attendance((select key from keys), private.today(), private.today())
  -> 'days' -> 0 ->> 'minutes')::int, 90, 'and Pooja''s minutes today');
select is(public.integration_attendance('hzk_wrong', private.today(), private.today()), null,
  'an unknown key reads nothing');
select throws_ok($$select public.integration_attendance((select key from keys), private.today() - 200, private.today())$$,
  '22023', null, 'at most 100 days at a time');
reset role;

select pg_temp.login('cl-owner@test.local');
select lives_ok($$select public.revoke_integration_key((select org from ids))$$, 'the owner revokes it');
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select is(public.integration_attendance((select key from keys), private.today(), private.today()), null,
  'a revoked key reads nothing');
reset role;

select * from finish();
rollback;
