-- Shops that close after midnight: a closing time before the opening time is the next morning;
-- until then the shop's day is the date it opened, for check-in, check-out, the automatic
-- check-out and the live board. Opening and closing at the same time is refused.
begin;
select plan(10);

select public.setup_client(
  p_customer_id => 'H-9201', p_business => 'Night Cafe', p_shop => 'Main',
  p_owner_email => 'owner-n@test.local', p_owner_name => 'Owner N',
  p_lat => 23.2, p_lng => 77.4, p_opens => '10:00', p_closes => '19:00');
create temp table night as
  select s.id as shop, s.org_id as org from public.shops s join public.orgs o on o.id = s.org_id
  where o.name = 'Night Cafe';

select throws_ok($$update public.shop_rules set opens = '10:00', closes = '10:00' where shop_id = (select shop from night)$$,
  '23514', null, 'opening and closing at the same time is refused');
select lives_ok($$update public.shop_rules set opens = '18:00', closes = '02:00' where shop_id = (select shop from night)$$,
  'closing after midnight is allowed');

-- The helpers, on a shop that opens 18:00 and closes 02:00.
select is(private.shop_close('2026-12-18', r), '2026-12-19 02:00+05:30'::timestamptz,
  'it closes at 2 am the next morning')
from public.shop_rules r where r.shop_id = (select shop from night);
select is(private.shop_time('2026-12-18', r, '00:30'), '2026-12-19 00:30+05:30'::timestamptz,
  'a shift starting at 12:30 am is the next morning')
from public.shop_rules r where r.shop_id = (select shop from night);
select is(private.shop_time('2026-12-18', r, '20:00'), '2026-12-18 20:00+05:30'::timestamptz,
  'a time after opening is the same evening')
from public.shop_rules r where r.shop_id = (select shop from night);

-- Now: the shop opened yesterday and closes half an hour from now, so it is still yesterday's day.
update public.shop_rules set grace_min = 0, early_min = 0, weekly_off = '{}',
  closes = least((now() at time zone 'Asia/Kolkata')::time + interval '30 minutes', time '23:57'),
  opens = least((now() at time zone 'Asia/Kolkata')::time + interval '31 minutes', time '23:58')
  where shop_id = (select shop from night);
select is(private.shop_today(s.id), private.today() - 1, 'the shop''s day is still yesterday')
from public.shops s where s.id = (select shop from night);

insert into public.employees (id, org_id, shop_id, name, join_date)
select '6e000000-0000-0000-0000-000000000001', s.org_id, s.id, 'Night Staff', date '2026-01-01'
from public.shops s where s.id = (select shop from night);

select is((public.record_checkin('6e000000-0000-0000-0000-000000000001', null, 5, 10) ->> 'ok')::boolean, true,
  'checking in after midnight works while the shop is open');
select is((select day from public.checkins where employee_id = '6e000000-0000-0000-0000-000000000001'),
  private.today() - 1, 'and the check-in is on the shop''s day');

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is((public.record_checkout('6e000000-0000-0000-0000-000000000001') ->> 'ok')::boolean, true,
  'checking out finds it');

-- Closing has not come yet, so nobody is checked out or marked absent by the system.
reset role;
select private.close_shop_day(s.id, private.today() - 1) from public.shops s where s.id = (select shop from night);
select is((select count(*) from public.day_status where set_by = 'system' and status = 'absent'
  and employee_id = '6e000000-0000-0000-0000-000000000001'), 0::bigint,
  'the day is not closed before the shop closes');

select * from finish();
rollback;
