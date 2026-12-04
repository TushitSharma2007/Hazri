export interface LateRule {
  /** Lates per calendar month that only warn (first client: 2). */
  freeLates: number;
  /** Fine for the first fined late, in paise (first client: ₹100 = 10000). */
  finePaise: number;
  /** true: every late after the free ones is fined; false: only the first one (spec Q1). */
  fineEvery: boolean;
}

export interface LateFine {
  date: string;
  /** 1-based count of this late within its month. */
  n: number;
  finePaise: number;
}

/** Numbers and fines the lates of ONE calendar month, in date order (spec §6.6, E3). */
export function lateFines(lateDates: readonly string[], rule: LateRule): LateFine[] {
  return [...lateDates].sort().map((date, i) => {
    const n = i + 1;
    const fined = n > rule.freeLates && (rule.fineEvery || n === rule.freeLates + 1);
    return { date, n, finePaise: fined ? rule.finePaise : 0 };
  });
}

/** "Late 2 of 3": the count against the late that brings the first fine. */
export function lateLabel(count: number, rule: LateRule): string {
  return `Late ${count} of ${rule.freeLates + 1}`;
}
