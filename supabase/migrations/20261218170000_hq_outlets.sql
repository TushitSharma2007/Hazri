-- Hazri HQ: a client can have several shops (outlets). HQ lists them all and adds new ones with
-- their own location and timings; the other rules are copied from the client's first shop.

create or replace function public.hq_client(p_org uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', o.id,
    'customerId', o.customer_id,
    'name', o.name,
    'city', o.city,
    'ownerMobile', o.owner_mobile,
    'employeeLimit', o.employee_limit,
    'graceDays', o.grace_days,
    'createdAt', o.created_at,
    'staffCount', (select count(*) from public.employees e where e.org_id = o.id and e.is_active),
    'subscription', private.subscription_state(o.id),
    'shop', (select jsonb_build_object('id', s.id, 'name', s.name, 'rules', to_jsonb(r))
             from public.shops s, lateral private.rules_on(s.id, private.today()) r
             where s.org_id = o.id order by s.created_at limit 1),
    'shops', (select coalesce(jsonb_agg(jsonb_build_object(
                'id', s.id, 'name', s.name, 'rules', to_jsonb(r),
                'staffCount', (select count(*) from public.employees e
                               where e.shop_id = s.id and e.is_active))
                order by s.created_at), '[]')
              from public.shops s, lateral private.rules_on(s.id, private.today()) r
              where s.org_id = o.id),
    'people', (select coalesce(jsonb_agg(jsonb_build_object(
                 'userId', m.user_id, 'role', m.role, 'name', p.full_name, 'email', u.email,
                 'active', m.is_active, 'lastSignIn', u.last_sign_in_at) order by m.role, p.full_name), '[]')
               from public.memberships m
               join public.profiles p on p.id = m.user_id
               join auth.users u on u.id = m.user_id
               where m.org_id = o.id and m.role in ('owner', 'admin')),
    'periods', (select coalesce(jsonb_agg(to_jsonb(sp) order by sp.starts_on desc), '[]')
                from public.subscription_periods sp where sp.org_id = o.id))
  from public.orgs o where o.id = p_org;
$$;

create function public.hq_add_shop(p_org uuid, p_name text, p_lat double precision,
  p_lng double precision, p_opens time, p_closes time)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_shop uuid;
  v_rules public.shop_rules;
begin
  if not exists (select 1 from public.orgs where id = p_org) then raise exception 'No such client'; end if;
  if length(trim(coalesce(p_name, ''))) not between 1 and 120 then
    raise exception 'Give the outlet a name.';
  end if;
  if exists (select 1 from public.shops where org_id = p_org and lower(name) = lower(trim(p_name))) then
    raise exception 'This client already has an outlet with that name.';
  end if;
  if p_opens = p_closes then raise exception 'Opening and closing can’t be the same time.'; end if;
  select r.* into v_rules from public.shops s, lateral private.rules_on(s.id, private.today()) r
    where s.org_id = p_org order by s.created_at limit 1;
  if v_rules.id is null then raise exception 'The client has no shop to copy the rules from.'; end if;

  insert into public.shops (org_id, name) values (p_org, trim(p_name)) returning id into v_shop;
  -- Like a new client: the first rules apply to every earlier day too.
  insert into public.shop_rules (org_id, shop_id, effective_from, opens, closes, grace_min,
    early_min, lat, lng, radius_m, max_accuracy_m, weekly_off, free_lates, late_fine_paise,
    late_fine_every)
  values (p_org, v_shop, date '2000-01-01', p_opens, p_closes, v_rules.grace_min,
    v_rules.early_min, p_lat, p_lng, v_rules.radius_m, v_rules.max_accuracy_m,
    v_rules.weekly_off, v_rules.free_lates, v_rules.late_fine_paise, v_rules.late_fine_every);
  insert into public.audit_log (org_id, action, details)
  values (p_org, 'hq.add_shop', jsonb_build_object('shop', v_shop, 'name', trim(p_name)));
  return v_shop;
end $$;

revoke all on function public.hq_client(uuid) from public, anon, authenticated;
grant execute on function public.hq_client(uuid) to service_role;
revoke all on function public.hq_add_shop(uuid, text, double precision, double precision, time, time)
  from public, anon, authenticated;
grant execute on function public.hq_add_shop(uuid, text, double precision, double precision, time, time)
  to service_role;
