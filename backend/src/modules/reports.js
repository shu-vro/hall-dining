import { Router } from 'express';
import { and, gte, lt, sql } from 'drizzle-orm';
import { mealTokens, expenses, users } from '../db/schema.js';
import { requireRole } from '../lib/http.js';
import { monthRange } from '../lib/dates.js';

export function createReportRepo(db) {
  return {
    tokenTotals: (from, to) =>
      db
        .select({
          kind: mealTokens.kind,
          amount: sql`coalesce(sum(${mealTokens.amount}), 0)`.mapWith(Number),
          lunch: sql`count(*) filter (where ${mealTokens.lunch})`.mapWith(Number),
          dinner: sql`count(*) filter (where ${mealTokens.dinner})`.mapWith(Number),
        })
        .from(mealTokens)
        .where(and(gte(mealTokens.date, from), lt(mealTokens.date, to)))
        .groupBy(mealTokens.kind),
    expenseTotal: async (from, to) =>
      (
        await db
          .select({ total: sql`coalesce(sum(${expenses.amount}), 0)`.mapWith(Number) })
          .from(expenses)
          .where(and(gte(expenses.date, from), lt(expenses.date, to)))
      )[0].total,
    walletTotal: async () => (await db.select({ total: sql`coalesce(sum(${users.balance}), 0)`.mapWith(Number) }).from(users))[0].total,
  };
}

export function createReportService({ repo }) {
  return {
    // Money taken for the month's meals against what the market cost. A surplus or deficit tells
    // the manager whether the meal rate is right.
    async monthly(month) {
      const [from, to] = monthRange(month);
      const [rows, expenseTotal, walletHeld] = await Promise.all([repo.tokenTotals(from, to), repo.expenseTotal(from, to), repo.walletTotal()]);
      const sum = (kind, field) => rows.find((r) => r.kind === kind)?.[field] ?? 0;
      const income = { regular: sum('regular', 'amount'), guest: sum('guest', 'amount'), fest: sum('fest', 'amount') };
      income.total = income.regular + income.guest + income.fest;
      const meals = {
        lunch: rows.reduce((n, r) => n + r.lunch, 0),
        dinner: rows.reduce((n, r) => n + r.dinner, 0),
      };
      return { month, income, meals, expenses: expenseTotal, surplus: income.total - expenseTotal, walletHeld };
    },
  };
}

export function reportsRouter(service, auth) {
  const r = Router();
  r.get('/:month', auth, requireRole('manager'), async (req, res) => res.json(await service.monthly(req.params.month)));
  return r;
}
