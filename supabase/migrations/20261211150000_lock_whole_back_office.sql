-- When the subscription is locked, EVERYTHING the admin does is locked (owner decision, 11 Dec
-- 2026; replaces the earlier rule that fixing attendance is never locked). Marking days,
-- correcting times and half days go through these two tables.
-- Employees are not affected: check-in, join and PIN run as the service role, and auto check-out
-- and Absent run from cron. guard_back_office lets both through.
-- ADDITIVE: two triggers, plus the wording of the refusal.

create or replace function private.guard_back_office()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  if (select auth.uid()) is null or (select auth.role()) = 'service_role' then
    return coalesce(new, old);
  end if;
  if tg_op = 'DELETE' then v_org := old.org_id; else v_org := new.org_id; end if;
  if private.subscription_state(v_org) ->> 'state' = 'locked' then
    raise exception 'Your Hazri subscription has ended. Staff can still check in. Call Hazri support to renew.'
      using errcode = '42501', hint = 'subscription_locked';
  end if;
  return coalesce(new, old);
end $$;

create trigger guard_back_office before insert or update or delete on public.checkins
  for each row execute function private.guard_back_office();
create trigger guard_back_office before insert or update or delete on public.day_status
  for each row execute function private.guard_back_office();
