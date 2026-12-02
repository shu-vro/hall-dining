import { Router } from 'express';
import { and, eq, gte, lt, desc, count, sql } from 'drizzle-orm';
import { mealTokens, fests, users } from '../db/schema.js';
import { HttpError, requireRole } from '../lib/http.js';
import { moveMoney } from '../lib/ledger.js';
import { addDays, cutoffFor, isDate, toISODate } from '../lib/dates.js';
import { createPricing, parseMeal } from './pricing.js';

const ALREADY = {
  regular: 'You already have a meal token for this date',
  guest: 'You already have a guest coupon for this date',
  fest: 'You already have a coupon for this fest',
};
const LABEL = { regular: 'Meal token', guest: 'Guest coupon', fest: 'Fest coupon' };
const LEDGER_TYPE = { regular: 'meal', guest: 'guest', fest: 'fest' };

export function createTokenRepo(db) {
  return {
    // One transaction: check the guest limit, record the token, take the money.
    // If any step fails (no balance, duplicate token, limit reached) nothing is saved.
    purchase: ({ userId, date, kind, lunch, dinner, festId, amount, guestLimit }) =>
      db.transaction(async (tx) => {
        if (kind === 'guest') {
          // Serialises guest purchases for one date so two people cannot both take the last coupon.
          await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`guest:${date}`}))`);
          const [{ n }] = await tx.select({ n: count() }).from(mealTokens).where(and(eq(mealTokens.date, date), eq(mealTokens.kind, 'guest')));
          if (n >= guestLimit) throw new HttpError(409, 'No guest coupons left for this date');
        }
        const [token] = await tx
          .insert(mealTokens)
          .values({ userId, date, kind, lunch, dinner, festId, amount })
          .onConflictDoNothing()
          .returning();
        if (!token) throw new HttpError(409, ALREADY[kind]);
        await moveMoney(tx, { userId, delta: -amount, type: LEDGER_TYPE[kind], note: `${LABEL[kind]} for ${date}` });
        return token;
      }),

    tokensForUserOn: (userId, date) => db.select().from(mealTokens).where(and(eq(mealTokens.userId, userId), eq(mealTokens.date, date))),

    guestCount: async (date) =>
      (await db.select({ n: count() }).from(mealTokens).where(and(eq(mealTokens.date, date), eq(mealTokens.kind, 'guest'))))[0].n,

    upcomingFests: (today, userId = 0) =>
      db
        .select({
          id: fests.id,
          name: fests.name,
          date: fests.date,
          meal: fests.meal,
          price: fests.price,
          // Written with table names: inside a select list Drizzle prints columns unqualified, so
          // "fest_id" = "id" would compare against meal_tokens.id and never match.
          bought: sql`exists (select 1 from meal_tokens t where t.fest_id = fests.id and t.user_id = ${userId})`.mapWith(Boolean),
        })
        .from(fests)
        .where(gte(fests.date, today))
        .orderBy(fests.date),

    // Tokens bought between two instants, with who bought them. Newest first.
    soldBetween: (from, to) =>
      db
        .select({
          id: mealTokens.id,
          name: users.name,
          email: users.email,
          kind: mealTokens.kind,
          date: mealTokens.date,
          lunch: mealTokens.lunch,
          dinner: mealTokens.dinner,
          amount: mealTokens.amount,
          createdAt: mealTokens.createdAt,
        })
        .from(mealTokens)
        .innerJoin(users, eq(users.id, mealTokens.userId))
        .where(and(gte(mealTokens.createdAt, from), lt(mealTokens.createdAt, to)))
        .orderBy(desc(mealTokens.createdAt)),

    findFest: async (id) => (await db.select().from(fests).where(eq(fests.id, id)))[0],

    async createFest(fest) {
      const [row] = await db.insert(fests).values(fest).onConflictDoNothing().returning();
      if (!row) throw new HttpError(409, 'There is already a fest on that date');
      return row;
    },

    listForUser: (userId, limit) =>
      db
        .select({ date: mealTokens.date, kind: mealTokens.kind, lunch: mealTokens.lunch, dinner: mealTokens.dinner, amount: mealTokens.amount })
        .from(mealTokens)
        .where(eq(mealTokens.userId, userId))
        .orderBy(desc(mealTokens.date), mealTokens.kind)
        .limit(limit),

    kitchenCount: (date) =>
      db
        .select({
          kind: mealTokens.kind,
          lunch: sql`count(*) filter (where ${mealTokens.lunch})`.mapWith(Number),
          dinner: sql`count(*) filter (where ${mealTokens.dinner})`.mapWith(Number),
        })
        .from(mealTokens)
        .where(eq(mealTokens.date, date))
        .groupBy(mealTokens.kind),
  };
}

export function createTokenService({ repo, settings, events, clock = () => new Date(), cutoffHours }) {
  const today = () => toISODate(clock());
  const tomorrow = () => addDays(today(), 1);
  const isOpen = (date) => clock() < cutoffFor(date, cutoffHours);
  const ensureOpen = (date) => {
    if (!isOpen(date)) throw new HttpError(409, `Purchases for ${date} are closed`);
  };

  return {
    async status(userId) {
      const date = tomorrow();
      const [rates, mine, guestUsed, upcoming] = await Promise.all([
        settings.get(),
        repo.tokensForUserOn(userId, date),
        repo.guestCount(date),
        repo.upcomingFests(today(), userId),
      ]);
      return {
        date,
        open: isOpen(date),
        mealRate: rates.mealRate,
        guestRate: rates.guestRate,
        guestLimit: rates.guestDailyLimit,
        guestAvailable: Math.max(0, rates.guestDailyLimit - guestUsed),
        regular: mine.find((t) => t.kind === 'regular') ?? null,
        guest: mine.find((t) => t.kind === 'guest') ?? null,
        fests: upcoming.map((f) => {
          const opensOn = addDays(f.date, -1);
          return { ...f, opensOn, canBuy: today() === opensOn && isOpen(f.date) && !f.bought };
        }),
      };
    },

    async buy(userId, kind, { meal, festId } = {}) {
      const rates = await settings.get();
      let order;
      if (kind === 'regular' || kind === 'guest') {
        const date = tomorrow();
        ensureOpen(date);
        const selection = parseMeal(meal);
        order = { date, ...selection, amount: createPricing(kind, { settings: rates }).price(selection) };
      } else if (kind === 'fest') {
        const fest = await repo.findFest(Number(festId));
        if (!fest) throw new HttpError(404, 'Fest not found');
        const opensOn = addDays(fest.date, -1);
        if (today() !== opensOn) throw new HttpError(409, `Coupons for ${fest.name} are sold on ${opensOn}`);
        ensureOpen(fest.date);
        const selection = { lunch: fest.meal === 'lunch', dinner: fest.meal === 'dinner' };
        order = { date: fest.date, festId: fest.id, ...selection, amount: createPricing('fest', { settings: rates, fest }).price(selection) };
      } else {
        throw new HttpError(400, 'Token kind must be regular, guest or fest');
      }
      const token = await repo.purchase({ userId, kind, guestLimit: rates.guestDailyLimit, ...order });
      events?.emit('token:purchased', token);
      return token;
    },

    summary: (userId) => repo.listForUser(userId, 30),

    async kitchen(date = tomorrow()) {
      if (!isDate(date)) throw new HttpError(400, 'Date must look like YYYY-MM-DD');
      const rows = await repo.kitchenCount(date);
      const get = (kind, meal) => rows.find((r) => r.kind === kind)?.[meal] ?? 0;
      const meal = (m) => {
        const counts = { members: get('regular', m), guests: get('guest', m), fest: get('fest', m) };
        return { ...counts, total: counts.members + counts.guests + counts.fest };
      };
      return { date, lunch: meal('lunch'), dinner: meal('dinner') };
    },

    async createFest(managerId, { name, date, meal, price }) {
      name = String(name ?? '').trim();
      if (!name || !isDate(date) || date <= today() || !['lunch', 'dinner'].includes(meal) || !Number.isInteger(price) || price <= 0) {
        throw new HttpError(400, 'A fest needs a name, a future date, lunch or dinner, and a positive price');
      }
      const fest = await repo.createFest({ name, date, meal, price, createdBy: managerId });
      events?.emit('fest:created', fest);
      return fest;
    },

    listFests: () => repo.upcomingFests(today()),

    // Manager's list of tokens bought on a day (default today) and by whom.
    async sold(day = today()) {
      if (!isDate(day)) throw new HttpError(400, 'Date must look like YYYY-MM-DD');
      // Local midnight to local midnight, in the server's time zone (Asia/Dhaka in Docker).
      const items = await repo.soldBetween(new Date(`${day}T00:00:00`), new Date(`${addDays(day, 1)}T00:00:00`));
      return { date: day, count: items.length, total: items.reduce((sum, t) => sum + t.amount, 0), items };
    },
  };
}

export function tokensRouter(service, auth) {
  const r = Router();
  r.use(auth);
  r.get('/status', async (req, res) => res.json(await service.status(req.user.id)));
  r.get('/', async (req, res) => res.json(await service.summary(req.user.id)));
  r.post('/meal', async (req, res) => res.status(201).json(await service.buy(req.user.id, 'regular', req.body ?? {})));
  r.post('/guest', async (req, res) => res.status(201).json(await service.buy(req.user.id, 'guest', req.body ?? {})));
  r.post('/fests/:id', async (req, res) => res.status(201).json(await service.buy(req.user.id, 'fest', { festId: req.params.id })));
  r.get('/fests', async (req, res) => res.json(await service.listFests()));
  r.post('/fests', requireRole('manager'), async (req, res) => res.status(201).json(await service.createFest(req.user.id, req.body ?? {})));
  r.get('/kitchen', requireRole('manager'), async (req, res) => res.json(await service.kitchen(req.query.date)));
  r.get('/sold', requireRole('manager'), async (req, res) => res.json(await service.sold(req.query.date)));
  return r;
}
