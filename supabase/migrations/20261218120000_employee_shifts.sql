-- Shifts (owner request, 18 Dec 2026): staff work different shifts, so someone whose shift starts
-- at 2 pm is not late at 2 pm just because the shop opened at 9. Each employee may have a shift
-- (start, and optionally end); late is measured from their shift start plus the shop's grace
-- minutes. Without a shift, the shop's opening time is used as before. Late is decided once, at
-- check-in, so earlier days keep the mark they got.
alter table public.employees
  add column shift_start time,
  add column shift_end time,
  add constraint employees_shift_check check (shift_end is null or shift_start is not null);

create function public.set_employee_shift(p_employee uuid, p_start time, p_end time default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid := private.admin_org_of_employee(p_employee);
begin
  if p_end is not null and p_start is null then
    raise exception 'Set when the shift starts first.' using errcode = '22023';
  end if;
  update public.employees set shift_start = p_start, shift_end = case when p_start is null then null else p_end end
  where id = p_employee;
  perform private.audit(v_org, 'set_employee_shift', p_employee,
    jsonb_build_object('start', p_start, 'end', p_end));
end $$;
revoke all on function public.set_employee_shift(uuid, time, time) from public, anon;
grant execute on function public.set_employee_shift(uuid, time, time) to authenticated;

create or replace function pg_temp.patch(fn regprocedure, old text, new text) returns void
language plpgsql as $$
declare
  def text := pg_get_functiondef(fn);
  n int := (length(def) - length(replace(def, old, ''))) / length(old);
begin
  if n <> 1 then
    raise exception 'patch of %: found % times: %', fn, n, old;
  end if;
  execute replace(def, old, new);
end;
$$;

-- Late from the person's own shift start when they have one.
select pg_temp.patch('public.record_checkin(uuid,uuid,integer,integer)',
  $$v_late := not v_off and v_now > v_open + make_interval(mins => v_rules.grace_min);$$,
  $$v_late := not v_off and v_now > coalesce(private.ist(v_day, v_emp.shift_start), v_open)
    + make_interval(mins => v_rules.grace_min);$$);

-- Counter's Attendance tab shows each person's shift.
select pg_temp.patch('public.integration_attendance(text,date,date)',
  $$'day', x.day, 'shopId', e.shop_id, 'employeeId', e.id, 'name', e.name,$$,
  $$'day', x.day, 'shopId', e.shop_id, 'employeeId', e.id, 'name', e.name,
          'shiftStart', to_char(e.shift_start, 'HH24:MI'), 'shiftEnd', to_char(e.shift_end, 'HH24:MI'),$$);
