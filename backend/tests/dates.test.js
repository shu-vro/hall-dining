import { describe, it, expect } from 'vitest';
import { isDate, monthRange, toISODate, addDays, cutoffFor } from '../src/lib/dates.js';

describe('isDate', () => {
  it('accepts YYYY-MM-DD and rejects anything else', () => {
    expect(isDate('2026-12-05')).toBe(true);
    expect(isDate('2026-13-05')).toBe(false);
    expect(isDate('05-12-2026')).toBe(false);
    expect(isDate(undefined)).toBe(false);
  });
});

describe('toISODate and addDays', () => {
  it('formats local dates', () => {
    expect(toISODate(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });

  it('moves across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('cutoffFor', () => {
  it('is 10 PM the night before with a 2 hour cutoff', () => {
    expect(cutoffFor('2026-12-05', 2)).toEqual(new Date(2026, 11, 4, 22, 0));
  });

  it('is midnight with a 0 hour cutoff', () => {
    expect(cutoffFor('2027-01-01', 0)).toEqual(new Date(2027, 0, 1, 0, 0));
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
