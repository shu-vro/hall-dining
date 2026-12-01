import { Router } from 'express';
import { and, gte, lt, desc } from 'drizzle-orm';
import { expenses } from '../db/schema.js';
import { HttpError, requireRole } from '../lib/http.js';
import { isDate, monthRange } from '../lib/dates.js';

export function createExpenseRepo(db) {
  return {
    create: async (expense) => (await db.insert(expenses).values(expense).returning())[0],
    listBetween: (from, to) =>
      db
        .select()
        .from(expenses)
        .where(and(gte(expenses.date, from), lt(expenses.date, to)))
        .orderBy(desc(expenses.date), desc(expenses.id)),
  };
}

export function createExpenseService({ repo, events }) {
  return {
    async add(managerId, { date, item, amount }) {
      item = String(item ?? '').trim();
      if (!isDate(date) || !item || !Number.isInteger(amount) || amount <= 0) {
        throw new HttpError(400, 'Date, item and a positive whole-taka amount are required');
      }
      const expense = await repo.create({ date, item, amount, addedBy: managerId });
      events?.emit('expense:added', expense);
      return expense;
    },

    async listForMonth(month) {
      const items = await repo.listBetween(...monthRange(month));
      return { total: items.reduce((sum, e) => sum + e.amount, 0), items };
    },
  };
}

export function expensesRouter(service, auth) {
  const r = Router();
  r.use(auth);
  r.get('/', async (req, res) => res.json(await service.listForMonth(req.query.month)));
  r.post('/', requireRole('manager'), async (req, res) => res.status(201).json(await service.add(req.user.id, req.body ?? {})));
  return r;
}
