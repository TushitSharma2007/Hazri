import { Button, Icon } from '@repo/ui';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { monthName } from '../lib/format.ts';

export function MonthNav({ year, month, shift }: { year: number; month: number; shift: (by: number) => void }) {
  return (
    <div className="flex items-center justify-between">
      <Button variant="ghost" aria-label="Previous month" onClick={() => { shift(-1); }}>
        <Icon icon={ChevronLeft} size={22} />
      </Button>
      <h2 className="text-md font-semibold">
        {monthName(month)} {year}
      </h2>
      <Button variant="ghost" aria-label="Next month" onClick={() => { shift(1); }}>
        <Icon icon={ChevronRight} size={22} />
      </Button>
    </div>
  );
}
