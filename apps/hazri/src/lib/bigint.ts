// Chrome 66 has no BigInt. zod builds its 64-bit limits with it while loading, which stopped the
// whole app; Hazri validates no such numbers, so a plain number is enough there.
const scope = globalThis as { BigInt?: unknown };
if (typeof scope.BigInt === 'undefined') scope.BigInt = (value: string | number) => Number(value);

export {};
