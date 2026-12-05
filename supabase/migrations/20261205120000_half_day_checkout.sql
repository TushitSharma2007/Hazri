-- Half day from the Live screen: the owner taps someone who is in the shop, and the server checks
-- them out NOW (server time) and marks today a half day. A late day stays late (both effects apply,
-- spec §6.5). Already checked out: the out time is kept and only the half-day flag is set.
-- ADDITIVE ONLY: one new function. Fixing attendance is never locked by the subscription
-- (checkins and day_status have no lock trigger), so this works even after a subscription lapses.

create function public.half_day_checkout(p_employee uuid, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid := private.admin_org_of_employee(p_employee);
  v_day date := private.today();
  v_checkin public.checkins;
begin
  select * into v_checkin from public.checkins where employee_id = p_employee and day = v_day;
  if v_checkin.id is null then
    raise exception 'They have not checked in today. To mark a half day without a check-in, use Register.'
      using errcode = 'P0001', hint = 'not_checked_in';
  end if;

  if v_checkin.out_at is null then
    update public.checkins set out_at = greatest(now(), in_at), out_kind = 'admin'
      where id = v_checkin.id
      returning * into v_checkin;
  end if;

  insert into public.day_status (org_id, employee_id, day, status, half_day, note, set_by, updated_by)
  values (v_org, p_employee, v_day, case when v_checkin.late then 'late' else 'present' end::public.day_kind,
    true, coalesce(nullif(trim(p_note), ''), 'Half day'), 'admin', (select auth.uid()))
  on conflict (employee_id, day) do update set
    half_day = true,
    note = coalesce(nullif(trim(p_note), ''), public.day_status.note, 'Half day'),
    set_by = 'admin', updated_by = excluded.updated_by, updated_at = now();

  perform private.audit(v_org, 'day.half_day_checkout', p_employee, jsonb_build_object(
    'day', v_day, 'out_at', v_checkin.out_at, 'note', p_note));
  return jsonb_build_object('outAt', v_checkin.out_at, 'late', v_checkin.late);
end $$;

revoke all on function public.half_day_checkout(uuid, text) from public, anon;
grant execute on function public.half_day_checkout(uuid, text) to authenticated;
