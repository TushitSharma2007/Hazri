-- Delete a deactivated person for good (owner decision, 11 Dec 2026): attendance, salary, advances,
-- payouts, PIN, phones and their login all go. Only after Deactivate, so one wrong tap is never
-- enough. It is staff management, so the subscription lock applies (guard_back_office on employees).
-- The audit log keeps its lines, including who deleted whom.
-- ADDITIVE ONLY: one new function.

create function public.delete_employee(p_employee uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid := private.admin_org_of_employee(p_employee);
  v_emp public.employees;
begin
  select * into v_emp from public.employees where id = p_employee for update;
  if v_emp.is_active then
    raise exception 'Deactivate % first, then delete.', v_emp.name using errcode = 'P0001', hint = 'still_active';
  end if;

  perform private.audit(v_org, 'employee.delete', p_employee, jsonb_build_object(
    'name', v_emp.name, 'join_date', v_emp.join_date, 'leave_date', v_emp.leave_date,
    'advances_paise', (select coalesce(sum(amount_paise), 0) from public.advances where employee_id = p_employee),
    'payouts_paise', (select coalesce(sum(amount_paise), 0) from public.payouts where employee_id = p_employee)));

  delete from public.employees where id = p_employee; -- everything else cascades

  -- Their login too, but only a staff login that belongs to nothing else.
  delete from auth.users u
    where u.id = v_emp.user_id and u.email like '%@staff.invalid'
      and not exists (select 1 from public.memberships m
        where m.user_id = u.id and (m.org_id <> v_org or m.role <> 'employee'));
end $$;

revoke all on function public.delete_employee(uuid) from public, anon;
grant execute on function public.delete_employee(uuid) to authenticated;
