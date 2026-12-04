/** Who business owners contact about their subscription. */
const support: { name: string; phone: string } = {
  name: 'Hazri support',
  phone: '+91 91833 11558',
};

/** Product and domain names. Rename products here only. */
export const brand = {
  hazri: { name: 'Hazri' },
  support,
} as const;
