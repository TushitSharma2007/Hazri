import { describe, expect, it } from 'vitest';
import { brand } from './brand.ts';

describe('brand', () => {
  it('names the product', () => {
    expect(brand.hazri.name).toBe('Hazri');
  });
});
