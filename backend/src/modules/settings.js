import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { settings } from '../db/schema.js';
import { HttpError, requireRole } from '../lib/http.js';

const FIELDS = ['mealRate', 'guestRate', 'guestDailyLimit', 'minRecharge'];

export function createSettingsRepo(db) {
  return {
    // The single settings row is created with its default rates the first time it is read.
    async get() {
      await db.insert(settings).values({ id: 1 }).onConflictDoNothing();
      return (await db.select().from(settings).where(eq(settings.id, 1)))[0];
    },
    async update(values) {
      await db.insert(settings).values({ id: 1 }).onConflictDoNothing();
      return (await db.update(settings).set(values).where(eq(settings.id, 1)).returning())[0];
    },
  };
}

export function createSettingsService({ repo, events }) {
  return {
    get: () => repo.get(),

    async update(input) {
      const values = Object.fromEntries(FIELDS.filter((f) => f in input).map((f) => [f, input[f]]));
      const valid = Object.values(values).every((v) => Number.isInteger(v) && v > 0);
      if (!Object.keys(values).length || !valid) {
        throw new HttpError(400, 'Rates, limits and minimum recharge must be positive whole numbers');
      }
      const updated = await repo.update(values);
      events?.emit('settings:changed', updated);
      return updated;
    },
  };
}

export function settingsRouter(service, auth) {
  const r = Router();
  r.use(auth);
  r.get('/', async (req, res) => res.json(await service.get()));
  r.put('/', requireRole('manager'), async (req, res) => res.json(await service.update(req.body ?? {})));
  return r;
}
