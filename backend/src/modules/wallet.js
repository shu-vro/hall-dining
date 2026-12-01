import { Router } from 'express';
import { and, eq, gte, lt, desc, count, sql } from 'drizzle-orm';
import { users, walletTransactions } from '../db/schema.js';
import { HttpError, requireRole } from '../lib/http.js';
import { verifyPassword } from '../lib/auth.js';
import { moveMoney, lockWallets } from '../lib/ledger.js';
import { addDays, isDate, toISODate } from '../lib/dates.js';

const TYPES = ['recharge', 'meal', 'guest', 'fest', 'transfer_in', 'transfer_out'];
const STATUSES = ['pending', 'completed', 'rejected'];
const PAGE_SIZE = 15;

export function createWalletRepo(db) {
  return {
    balance: async (userId) => (await db.select({ b: users.balance }).from(users).where(eq(users.id, userId)))[0]?.b ?? 0,

    hasOfflineRequestOn: async (userId, date) =>
      (
        await db
          .select({ n: count() })
          .from(walletTransactions)
          .where(
            and(
              eq(walletTransactions.userId, userId),
              eq(walletTransactions.type, 'recharge'),
              eq(walletTransactions.method, 'offline'),
              sql`${walletTransactions.createdAt}::date = ${date}`,
            ),
          )
      )[0].n > 0,

    createPending: async (entry) =>
      (await db.insert(walletTransactions).values({ ...entry, status: 'pending' }).returning())[0],

    credit: (userId, amount, entry) => db.transaction((tx) => moveMoney(tx, { userId, delta: amount, ...entry })),

    // Approving turns the pending line into a completed one and credits the wallet, in one transaction.
    review: (id, approve, managerId) =>
      db.transaction(async (tx) => {
        const [req] = await tx.select().from(walletTransactions).where(eq(walletTransactions.id, id)).for('update');
        if (!req || req.status !== 'pending') return null;
        if (!approve) {
          return (
            await tx.update(walletTransactions).set({ status: 'rejected', reviewedBy: managerId }).where(eq(walletTransactions.id, id)).returning()
          )[0];
        }
        const [wallet] = await tx.select({ balance: users.balance }).from(users).where(eq(users.id, req.userId)).for('update');
        const balance = wallet.balance + req.amount;
        await tx.update(users).set({ balance }).where(eq(users.id, req.userId));
        return (
          await tx
            .update(walletTransactions)
            .set({ status: 'completed', balanceAfter: balance, reviewedBy: managerId })
            .where(eq(walletTransactions.id, id))
            .returning()
        )[0];
      }),

    transfer: (fromId, toId, amount, note) =>
      db.transaction(async (tx) => {
        await lockWallets(tx, [fromId, toId]);
        const out = await moveMoney(tx, { userId: fromId, delta: -amount, type: 'transfer_out', note, counterpartyId: toId });
        await moveMoney(tx, { userId: toId, delta: amount, type: 'transfer_in', note, counterpartyId: fromId });
        return out;
      }),

    async history(userId, { type, status, from, to, limit, offset }) {
      const where = and(
        eq(walletTransactions.userId, userId),
        type ? eq(walletTransactions.type, type) : undefined,
        status ? eq(walletTransactions.status, status) : undefined,
        from ? gte(walletTransactions.createdAt, new Date(`${from}T00:00:00`)) : undefined,
        to ? lt(walletTransactions.createdAt, new Date(`${addDays(to, 1)}T00:00:00`)) : undefined,
      );
      const [items, [{ total }]] = await Promise.all([
        db.select().from(walletTransactions).where(where).orderBy(desc(walletTransactions.createdAt), desc(walletTransactions.id)).limit(limit).offset(offset),
        db.select({ total: count() }).from(walletTransactions).where(where),
      ]);
      return { items, total };
    },

    pending: () =>
      db
        .select({
          id: walletTransactions.id,
          amount: walletTransactions.amount,
          note: walletTransactions.note,
          createdAt: walletTransactions.createdAt,
          name: users.name,
          email: users.email,
        })
        .from(walletTransactions)
        .innerJoin(users, eq(users.id, walletTransactions.userId))
        .where(eq(walletTransactions.status, 'pending'))
        .orderBy(walletTransactions.createdAt),
  };
}

export function createWalletService({ repo, users, settings, gateways, events, clock = () => new Date() }) {
  return {
    balance: (userId) => repo.balance(userId),

    async recharge(userId, { amount, method, note }) {
      const { minRecharge } = await settings.get();
      if (!Number.isInteger(amount) || amount < minRecharge) {
        throw new HttpError(400, `Minimum recharge is ৳${minRecharge} (whole taka)`);
      }
      note = String(note ?? '').trim() || undefined;

      if (method === 'offline') {
        if (await repo.hasOfflineRequestOn(userId, toISODate(clock()))) {
          throw new HttpError(409, 'Only one offline recharge request per day');
        }
        const request = await repo.createPending({ userId, type: 'recharge', method: 'offline', amount, note });
        events?.emit('recharge:requested', request);
        return request;
      }

      if (method === 'bkash') {
        const { transactionId } = await gateways.bkash.pay({ amount, reference: `HD-${userId}-${Date.now()}` });
        const entry = await repo.credit(userId, amount, { type: 'recharge', method: 'bkash', reference: transactionId });
        events?.emit('wallet:recharged', entry);
        return entry;
      }

      throw new HttpError(400, 'Recharge method must be offline or bkash');
    },

    async review(managerId, id, decision) {
      if (!['approve', 'reject'].includes(decision)) throw new HttpError(400, 'Decision must be approve or reject');
      const result = await repo.review(Number(id), decision === 'approve', managerId);
      if (!result) throw new HttpError(409, 'This request is not pending');
      events?.emit('recharge:reviewed', result);
      return result;
    },

    async transfer(userId, { email, amount, note, password }) {
      if (!Number.isInteger(amount) || amount <= 0) throw new HttpError(400, 'Amount must be a positive whole number of taka');
      const me = await users.findById(userId);
      if (!me || !verifyPassword(String(password ?? ''), me.passwordHash)) throw new HttpError(401, 'Wrong password');
      const to = await users.findByEmail(String(email ?? '').trim().toLowerCase());
      if (!to) throw new HttpError(404, 'No member with that email');
      if (to.id === me.id) throw new HttpError(400, 'You cannot send money to yourself');
      const result = await repo.transfer(me.id, to.id, amount, String(note ?? '').trim() || undefined);
      events?.emit('wallet:transferred', { from: me, to, amount });
      return result;
    },

    async history(userId, query = {}) {
      const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
      const { items, total } = await repo.history(userId, {
        type: TYPES.includes(query.type) ? query.type : undefined,
        status: STATUSES.includes(query.status) ? query.status : undefined,
        from: isDate(query.from) ? query.from : undefined,
        to: isDate(query.to) ? query.to : undefined,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
      });
      return { items, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
    },

    pending: () => repo.pending(),
  };
}

export function walletRouter(service, auth) {
  const r = Router();
  r.use(auth);
  r.get('/', async (req, res) => res.json({ balance: await service.balance(req.user.id) }));
  r.get('/history', async (req, res) => res.json(await service.history(req.user.id, req.query)));
  r.post('/recharge', async (req, res) => res.status(201).json(await service.recharge(req.user.id, req.body ?? {})));
  r.post('/transfer', async (req, res) => res.status(201).json(await service.transfer(req.user.id, req.body ?? {})));
  r.get('/pending', requireRole('manager'), async (req, res) => res.json(await service.pending()));
  r.post('/recharges/:id/:decision', requireRole('manager'), async (req, res) =>
    res.json(await service.review(req.user.id, req.params.id, req.params.decision)),
  );
  return r;
}
