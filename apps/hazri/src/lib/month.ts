import { todayIst } from '@repo/db';
import { useState } from 'react';

export function useMonthState() {
  const today = todayIst();
  const [ym, setYm] = useState({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) });
  const shift = (by: number) => {
    setYm(({ year, month }) => {
      const m = month - 1 + by;
      return { year: year + Math.floor(m / 12), month: (((m % 12) + 12) % 12) + 1 };
    });
  };
  return { ...ym, shift };
}
