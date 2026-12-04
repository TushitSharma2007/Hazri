/** Modules an org can have switched on (`orgs.modules`). Keep in sync with the check constraint. */
export const MODULES = ['attendance', 'payroll', 'selfie', 'wifi', 'push'] as const;

export type Module = (typeof MODULES)[number];
