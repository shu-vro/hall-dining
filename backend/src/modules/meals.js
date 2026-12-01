import { Router } from 'express';
import { and, eq, gte, lt } from 'drizzle-orm';
import { meals } from '../db/schema.js';
import { HttpError } from '../lib/http.js';
import { isDate, monthRange } from '../lib/dates.js';

export function createMealRepo(db) {
  return {
    upsert: async (userId, date, isOn) =>
      (
        await db
          .insert(meals)
          .values({ userId, date, isOn })
          .onConflictDoUpdate({ target: [meals.userId, meals.date], set: { isOn } })
          .returning()
      )[0],
    listForUser: (userId, from, to) =>
      db
        .select({ date: meals.date, isOn: meals.isOn })
        .from(meals)
        .where(and(eq(meals.userId, userId), gte(meals.date, from), lt(meals.date, to)))
        .orderBy(meals.date),
  };
}

// The kitchen needs the head count before the day starts, so changes close `cutoffHours` before midnight.
export function cutoffFor(date, cutoffHours) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, -cutoffHours);
}

export function createMealService({ repo, events, clock = () => new Date(), cutoffHours }) {
  return {
    async toggle(userId, date, isOn) {
      if (!isDate(date)) throw new HttpError(400, 'Date must look like YYYY-MM-DD');
      if (typeof isOn !== 'boolean') throw new HttpError(400, 'isOn must be true or false');
      if (clock() >= cutoffFor(date, cutoffHours)) throw new HttpError(409, 'The cutoff for this day has passed');
      const meal = await repo.upsert(userId, date, isOn);
      events?.emit('meal:toggled', { userId, date, isOn });
      return meal;
    },

    listForMonth: (userId, month) => repo.listForUser(userId, ...monthRange(month)),
  };
}

export function mealsRouter(service, auth) {
  const r = Router();
  r.use(auth);
  r.get('/', async (req, res) => res.json(await service.listForMonth(req.user.id, req.query.month)));
  r.put('/:date', async (req, res) => res.json(await service.toggle(req.user.id, req.params.date, req.body?.isOn)));
  return r;
}
