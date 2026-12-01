import { Router } from 'express';
import { and, eq, gte, lt, sql } from 'drizzle-orm';
import { users, meals, expenses, payments } from '../db/schema.js';
import { requireRole } from '../lib/http.js';
import { monthRange } from '../lib/dates.js';

// Strategy: each class is one way of turning meals into a bill. The billing service
// does not care which one it gets, so a new rule is a new class, not a new if/else.
export class PerMealStrategy {
  charge({ meals, mealRate }) {
    return meals * mealRate;
  }
}

// Fixed charge covers costs that do not depend on meals (cook's salary, gas, utensils).
export class FixedPlusMealStrategy {
  constructor(fixed) {
    this.fixed = fixed;
  }
  charge({ meals, mealRate }) {
    return this.fixed + meals * mealRate;
  }
}

// Factory: turns the BILLING_STRATEGY config value into a strategy object.
export function createBillingStrategy(name, { fixedCharge = 0 } = {}) {
  switch (name) {
    case 'per-meal':
      return new PerMealStrategy();
    case 'fixed-plus-meal':
      return new FixedPlusMealStrategy(fixedCharge);
    default:
      throw new Error(`Unknown billing strategy: ${name}`);
  }
}

const round2 = (n) => Math.round(n * 100) / 100;

export function createBillingRepo(db) {
  return {
    totalExpense: async (from, to) =>
      (
        await db
          .select({ total: sql`coalesce(sum(${expenses.amount}), 0)`.mapWith(Number) })
          .from(expenses)
          .where(and(gte(expenses.date, from), lt(expenses.date, to)))
      )[0].total,
    mealCounts: (from, to) =>
      db
        .select({
          userId: users.id,
          name: users.name,
          meals: sql`count(${meals.id}) filter (where ${meals.isOn})`.mapWith(Number),
        })
        .from(users)
        .leftJoin(meals, and(eq(meals.userId, users.id), gte(meals.date, from), lt(meals.date, to)))
        .groupBy(users.id)
        .orderBy(users.name),
    paidByUser: async (month) => {
      const rows = await db
        .select({ userId: payments.userId, paid: sql`sum(${payments.amount})`.mapWith(Number) })
        .from(payments)
        .where(eq(payments.month, month))
        .groupBy(payments.userId);
      return new Map(rows.map((r) => [r.userId, r.paid]));
    },
  };
}

export function createBillingService({ repo, strategy }) {
  return {
    async monthly(month) {
      const [from, to] = monthRange(month);
      const [totalExpense, mealCounts, paid] = await Promise.all([
        repo.totalExpense(from, to),
        repo.mealCounts(from, to),
        repo.paidByUser(month),
      ]);
      const totalMeals = mealCounts.reduce((sum, r) => sum + r.meals, 0);
      // With no meals yet there is nothing to split the expense over.
      const mealRate = totalMeals > 0 ? round2(totalExpense / totalMeals) : 0;
      const bills = mealCounts.map(({ userId, name, meals }) => {
        const amount = round2(strategy.charge({ meals, mealRate }));
        const userPaid = paid.get(userId) ?? 0;
        return { userId, name, meals, amount, paid: userPaid, due: round2(amount - userPaid) };
      });
      return { month, totalExpense, totalMeals, mealRate, bills };
    },

    async forUser(month, userId) {
      const { bills, ...summary } = await this.monthly(month);
      return { ...summary, bill: bills.find((b) => b.userId === userId) ?? null };
    },
  };
}

export function billingRouter(service, auth) {
  const r = Router();
  r.use(auth);
  r.get('/:month/me', async (req, res) => res.json(await service.forUser(req.params.month, req.user.id)));
  r.get('/:month', requireRole('manager'), async (req, res) => res.json(await service.monthly(req.params.month)));
  return r;
}
