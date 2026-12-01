import { describe, it, expect } from 'vitest';
import { isDate, monthRange } from '../src/lib/dates.js';

describe('isDate', () => {
  it('accepts YYYY-MM-DD and rejects anything else', () => {
    expect(isDate('2026-12-05')).toBe(true);
    expect(isDate('2026-13-05')).toBe(false);
    expect(isDate('05-12-2026')).toBe(false);
    expect(isDate(undefined)).toBe(false);
  });
});

describe('monthRange', () => {
  it('gives the first day of the month and of the next month', () => {
    expect(monthRange('2026-03')).toEqual(['2026-03-01', '2026-04-01']);
  });

  it('rolls December over to January of the next year', () => {
    expect(monthRange('2026-12')).toEqual(['2026-12-01', '2027-01-01']);
  });

  it('rejects a bad month with 400', () => {
    expect(() => monthRange('2026-13')).toThrow(expect.objectContaining({ status: 400 }));
    expect(() => monthRange()).toThrow(expect.objectContaining({ status: 400 }));
  });
});
