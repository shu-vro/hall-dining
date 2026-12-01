import { describe, it, expect } from 'vitest';
import { toISODate, currentMonth, upcomingDays, formatTaka, escapeHtml } from '../src/format.js';

describe('date helpers', () => {
  it('formats local dates as YYYY-MM-DD', () => {
    expect(toISODate(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(currentMonth(new Date(2026, 11, 31))).toBe('2026-12');
  });

  it('lists upcoming days from tomorrow, across month ends', () => {
    expect(upcomingDays(3, new Date(2026, 11, 30, 15))).toEqual(['2026-12-31', '2027-01-01', '2027-01-02']);
  });
});

describe('formatTaka', () => {
  it('uses the taka sign and Indian digit grouping', () => {
    expect(formatTaka(125000.5)).toBe('৳1,25,000.5');
    expect(formatTaka(undefined)).toBe('৳0');
  });
});

describe('escapeHtml', () => {
  it('neutralizes markup typed by users', () => {
    expect(escapeHtml('<img src=x onerror="alert(1)">')).toBe('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
    expect(escapeHtml(null)).toBe('');
  });
});
