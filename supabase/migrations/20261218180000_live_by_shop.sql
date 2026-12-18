-- The Live board says which shop each person belongs to, so the app shows only the shop picked
-- at the top (a business with several outlets showed everyone together).
drop function public.live_status(uuid);
create function public.live_status(p_org uuid)
returns table(employee_id uuid, name text, status text, in_at timestamptz, out_at timestamptz,
  late boolean, half_day boolean, shop_id uuid)
language plpgsql stable security definer set search_path = '' as $$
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
      when private.is_off_day(e.shop_id, private.shop_today(e.shop_id)) then 'off'
      else 'not_yet'
    end,
    c.in_at, c.out_at, coalesce(c.late, false), coalesce(d.half_day, false), e.shop_id
  from public.employees e
  left join public.checkins c on c.employee_id = e.id and c.day = private.shop_today(e.shop_id)
  left join public.day_status d on d.employee_id = e.id and d.day = private.shop_today(e.shop_id)
  where e.org_id = p_org and e.is_active and e.join_date <= private.shop_today(e.shop_id)
  order by e.name;
end $$;
revoke all on function public.live_status(uuid) from public, anon;
grant execute on function public.live_status(uuid) to authenticated, service_role;
