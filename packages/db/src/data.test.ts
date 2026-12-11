import { describe, expect, it } from 'vitest';
import { employeePay, payrollStaff, type MonthData } from './data.ts';

function december(today: string, leaveDate: string | null, month = 12): MonthData {
  return {
    year: 2026,
    month,
    today,
    rules: [],
    holidays: [],
    employees: [
      { id: 'a', name: 'Asha', phone: null, join_date: '2026-11-01', leave_date: null, is_active: true },
      { id: 'b', name: 'Bina', phone: null, join_date: '2026-11-01', leave_date: leaveDate, is_active: leaveDate === null },
    ],
    salaries: ['a', 'b'].map((id) => ({ employee_id: id, monthly_paise: 3_100_000, effective_from: '2026-11-01' })),
    statuses: [],
    checkins: [],
    advances: [],
    payouts: [],
  };
}

describe('pay after someone is deactivated', () => {
  it('stops on the leaving day; the others keep earning', () => {
    const data = december('2026-12-11', '2026-12-06');
    expect(employeePay(data, 'a').basePaise).toBe(1_100_000);
    expect(employeePay(data, 'b').basePaise).toBe(600_000);
    expect(employeePay(data, 'b').payableDays).toBe(6);
  });

  it('is not changed for a month they left after', () => {
    expect(employeePay(december('2027-01-20', '2027-01-05'), 'b').payableDays).toBe(31);
  });

  it('drops them from later months unless money was recorded there', () => {
    const data = december('2026-12-11', '2026-11-20');
    expect(payrollStaff(data).map((e) => e.id)).toEqual(['a']);
    data.payouts.push({ id: 'p', employee_id: 'b', amount_paise: 100, day: '2026-12-02', mode: 'cash', note: null });
    expect(payrollStaff(data).map((e) => e.id)).toEqual(['a', 'b']);
    expect(employeePay(data, 'b').basePaise).toBe(0);
  });
});
