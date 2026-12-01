import { describe, it, expect, vi } from 'vitest';
import {
  PerMealStrategy,
  FixedPlusMealStrategy,
  createBillingStrategy,
  createBillingService,
} from '../src/modules/billing.js';

describe('billing strategies', () => {
  it('per-meal charges meals times the meal rate', () => {
    expect(new PerMealStrategy().charge({ meals: 40, mealRate: 55.5 })).toBe(2220);
  });

  it('fixed-plus-meal adds a fixed charge on top', () => {
    expect(new FixedPlusMealStrategy(300).charge({ meals: 40, mealRate: 55.5 })).toBe(2520);
  });
});

describe('createBillingStrategy (factory)', () => {
  it('builds the strategy named in config', () => {
    expect(createBillingStrategy('per-meal')).toBeInstanceOf(PerMealStrategy);
    const fixed = createBillingStrategy('fixed-plus-meal', { fixedCharge: 250 });
    expect(fixed).toBeInstanceOf(FixedPlusMealStrategy);
    expect(fixed.fixed).toBe(250);
  });

  it('fails fast on an unknown name', () => {
    expect(() => createBillingStrategy('free-food')).toThrow(/Unknown billing strategy/);
  });
});

function mockRepo({ totalExpense, mealCounts, paid = new Map() }) {
  return {
    totalExpense: vi.fn().mockResolvedValue(totalExpense),
    mealCounts: vi.fn().mockResolvedValue(mealCounts),
    paidByUser: vi.fn().mockResolvedValue(paid),
  };
}

describe('billing service', () => {
  const mealCounts = [
    { userId: 1, name: 'Nila', meals: 30 },
    { userId: 2, name: 'Rafi', meals: 10 },
  ];

  it('splits the month expense by meal rate', async () => {
    const repo = mockRepo({ totalExpense: 2000, mealCounts, paid: new Map([[1, 1000]]) });
    const report = await createBillingService({ repo, strategy: new PerMealStrategy() }).monthly('2026-12');

    expect(repo.totalExpense).toHaveBeenCalledWith('2026-12-01', '2027-01-01');
    expect(report).toMatchObject({ month: '2026-12', totalExpense: 2000, totalMeals: 40, mealRate: 50 });
    expect(report.bills).toEqual([
      { userId: 1, name: 'Nila', meals: 30, amount: 1500, paid: 1000, due: 500 },
      { userId: 2, name: 'Rafi', meals: 10, amount: 500, paid: 0, due: 500 },
    ]);
  });

  it('rounds the meal rate to paisa', async () => {
    const repo = mockRepo({ totalExpense: 1000, mealCounts: [{ userId: 1, name: 'Nila', meals: 3 }] });
    const report = await createBillingService({ repo, strategy: new PerMealStrategy() }).monthly('2026-12');
    expect(report.mealRate).toBe(333.33);
    expect(report.bills[0].amount).toBe(999.99);
  });

  // Regression: at the start of a month nobody has eaten yet and the rate came out as NaN/Infinity.
  it('gives a zero meal rate when no meals were taken', async () => {
    const repo = mockRepo({ totalExpense: 1850, mealCounts: [{ userId: 1, name: 'Nila', meals: 0 }] });
    const report = await createBillingService({ repo, strategy: new PerMealStrategy() }).monthly('2026-12');
    expect(report.mealRate).toBe(0);
    expect(report.bills[0]).toMatchObject({ amount: 0, due: 0 });
  });

  it('uses whichever strategy it was given', async () => {
    const repo = mockRepo({ totalExpense: 2000, mealCounts });
    const report = await createBillingService({ repo, strategy: new FixedPlusMealStrategy(300) }).monthly('2026-12');
    expect(report.bills.map((b) => b.amount)).toEqual([1800, 800]);
  });

  it('returns one member\'s bill', async () => {
    const repo = mockRepo({ totalExpense: 2000, mealCounts });
    const bill = await createBillingService({ repo, strategy: new PerMealStrategy() }).forUser('2026-12', 2);
    expect(bill).toMatchObject({ mealRate: 50, bill: { name: 'Rafi', amount: 500 } });
  });
});
