import { describe, it, expect, vi } from 'vitest';
import { createReportService } from '../src/modules/reports.js';

describe('monthly accounts', () => {
  it('compares token income with market expenses', async () => {
    const repo = {
      tokenTotals: vi.fn().mockResolvedValue([
        { kind: 'regular', amount: 24000, lunch: 320, dinner: 280 },
        { kind: 'guest', amount: 1500, lunch: 12, dinner: 18 },
        { kind: 'fest', amount: 8000, lunch: 0, dinner: 100 },
      ]),
      expenseTotal: vi.fn().mockResolvedValue(31000),
      walletTotal: vi.fn().mockResolvedValue(56000),
    };
    const report = await createReportService({ repo }).monthly('2026-12');

    expect(repo.tokenTotals).toHaveBeenCalledWith('2026-12-01', '2027-01-01');
    expect(report).toEqual({
      month: '2026-12',
      income: { regular: 24000, guest: 1500, fest: 8000, total: 33500 },
      meals: { lunch: 332, dinner: 398 },
      expenses: 31000,
      surplus: 2500,
      walletHeld: 56000,
    });
  });

  it('shows a deficit as a negative surplus, and zeros for an empty month', async () => {
    const repo = { tokenTotals: vi.fn().mockResolvedValue([]), expenseTotal: vi.fn().mockResolvedValue(1850), walletTotal: vi.fn().mockResolvedValue(0) };
    const report = await createReportService({ repo }).monthly('2026-12');
    expect(report.income).toEqual({ regular: 0, guest: 0, fest: 0, total: 0 });
    expect(report.surplus).toBe(-1850);
  });

  it('rejects a bad month', async () => {
    const repo = { tokenTotals: vi.fn(), expenseTotal: vi.fn(), walletTotal: vi.fn() };
    await expect(createReportService({ repo }).monthly('Dec')).rejects.toMatchObject({ status: 400 });
  });
});
