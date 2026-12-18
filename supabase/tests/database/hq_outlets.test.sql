-- One owner, several outlets: Hazri HQ adds an outlet to a client with its own location and
-- timings, and an owner who runs two clients with the same email can read both, so the app can
-- offer every outlet. Adding outlets from HQ is for the secret key only.
begin;
select plan(10);

create function pg_temp.login(p_email text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', (select id from auth.users where email = p_email), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

select public.setup_client(
  p_customer_id => 'H-9301', p_business => 'Brew One', p_shop => 'Brew 10 No.',
  p_owner_email => 'owner-two@test.local', p_owner_name => 'Owner Two',
  p_lat => 23.2, p_lng => 77.4, p_opens => '09:00', p_closes => '22:00', p_grace_min => 7);
select public.setup_client(
  p_customer_id => 'H-9302', p_business => 'Brew Two', p_shop => 'Brew 11 No.',
  p_owner_email => 'owner-two@test.local', p_owner_name => 'Owner Two',
  p_lat => 23.3, p_lng => 77.5, p_opens => '10:00', p_closes => '23:00');
create temp table brew as select id as org from public.orgs where customer_id = 'H-9301';
grant select on brew to authenticated;

select lives_ok($$select public.hq_add_shop((select org from brew), 'Brew JK', 23.25, 77.45, '11:00', '01:00')$$,
  'HQ adds an outlet');
select results_eq($$select r.opens, r.closes, r.lat, r.grace_min from public.shops s
    join public.shop_rules r on r.shop_id = s.id where s.name = 'Brew JK'$$,
  $$values (time '11:00', time '01:00', 23.25::double precision, 7)$$,
  'it has its own timings and location, and the first shop''s other rules');
select is((select effective_from from public.shop_rules r join public.shops s on s.id = r.shop_id where s.name = 'Brew JK'),
  date '2000-01-01', 'its rules apply to earlier days too');
select throws_ok($$select public.hq_add_shop((select org from brew), 'brew jk', 23.25, 77.45, '11:00', '22:00')$$,
  'P0001', 'This client already has an outlet with that name.', 'the same name twice is refused');
select throws_ok($$select public.hq_add_shop((select org from brew), 'Brew X', 23.25, 77.45, '11:00', '11:00')$$,
  'P0001', null, 'opening and closing at the same time is refused');
select is(jsonb_array_length(public.hq_client((select org from brew)) -> 'shops'), 2,
  'HQ lists both outlets of the client');

select pg_temp.login('owner-two@test.local');
select is((select count(*)::int from public.memberships where is_active), 2,
  'the owner sees both businesses');
select is((select count(*)::int from public.shops), 3, 'and every outlet of both');
select throws_ok($$select public.hq_add_shop((select org from brew), 'Brew Y', 23.25, 77.45, '11:00', '22:00')$$,
  '42501', null, 'an owner can''t call the HQ function');
select throws_ok($$select public.hq_client((select org from brew))$$, '42501', null,
  'nor read HQ''s view of the client');
reset role;

select * from finish();
rollback;
