import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createWalletService } from '../src/modules/wallet.js';
import { hashPassword } from '../src/lib/auth.js';

const settings = { get: vi.fn().mockResolvedValue({ minRecharge: 500 }) };
const sender = { id: 1, name: 'Nila', email: 'nila@ruet.ac.bd', passwordHash: hashPassword('secret1') };
const receiver = { id: 2, name: 'Rafi', email: 'rafi@ruet.ac.bd' };

describe('wallet service', () => {
  let repo, users, bkash, events, now, service;
  beforeEach(() => {
    repo = {
      balance: vi.fn().mockResolvedValue(450),
      hasOfflineRequestOn: vi.fn().mockResolvedValue(false),
      createPending: vi.fn(async (e) => ({ id: 10, status: 'pending', ...e })),
      credit: vi.fn(async (userId, amount, e) => ({ id: 11, userId, amount, status: 'completed', ...e })),
      review: vi.fn(async (id, approve) => ({ id, status: approve ? 'completed' : 'rejected' })),
      transfer: vi.fn(async (from, to, amount) => ({ from, to, amount })),
      history: vi.fn().mockResolvedValue({ items: [], total: 0 }),
      pending: vi.fn(),
    };
    users = { findById: vi.fn().mockResolvedValue(sender), findByEmail: vi.fn().mockResolvedValue(receiver) };
    bkash = { pay: vi.fn().mockResolvedValue({ transactionId: 'BK-1' }) }; // mocked payment gateway
    events = { emit: vi.fn() };
    now = new Date(2026, 11, 2, 18, 0);
    service = createWalletService({ repo, users, settings, gateways: { bkash }, events, clock: () => now });
  });

  describe('recharge', () => {
    it('queues an offline recharge for the manager to approve', async () => {
      const r = await service.recharge(1, { amount: 1000, method: 'offline', note: ' Receipt 77 ' });
      expect(repo.createPending).toHaveBeenCalledWith({ userId: 1, type: 'recharge', method: 'offline', amount: 1000, note: 'Receipt 77' });
      expect(r.status).toBe('pending');
      expect(events.emit).toHaveBeenCalledWith('recharge:requested', r);
    });

    it('allows only one offline request per day', async () => {
      repo.hasOfflineRequestOn.mockResolvedValue(true);
      await expect(service.recharge(1, { amount: 1000, method: 'offline' })).rejects.toMatchObject({ status: 409 });
      expect(repo.hasOfflineRequestOn).toHaveBeenCalledWith(1, '2026-12-02');
    });

    it('credits a bKash recharge at once after the gateway confirms', async () => {
      const r = await service.recharge(1, { amount: 500, method: 'bkash' });
      expect(bkash.pay).toHaveBeenCalledWith({ amount: 500, reference: expect.stringMatching(/^HD-1-/) });
      expect(repo.credit).toHaveBeenCalledWith(1, 500, { type: 'recharge', method: 'bkash', reference: 'BK-1' });
      expect(r.status).toBe('completed');
    });

    it('credits nothing when bKash fails', async () => {
      bkash.pay.mockRejectedValue(new Error('network down'));
      await expect(service.recharge(1, { amount: 500, method: 'bkash' })).rejects.toThrow('network down');
      expect(repo.credit).not.toHaveBeenCalled();
    });

    // Boundary values around the minimum of 500.
    it.each([[499], [0], [500.5], ['500']])('rejects amount %j', async (amount) => {
      await expect(service.recharge(1, { amount, method: 'bkash' })).rejects.toMatchObject({ status: 400 });
    });

    it('accepts exactly the minimum', async () => {
      await expect(service.recharge(1, { amount: 500, method: 'bkash' })).resolves.toBeDefined();
    });

    it('rejects an unknown method', async () => {
      await expect(service.recharge(1, { amount: 500, method: 'nagad' })).rejects.toMatchObject({ status: 400 });
    });
  });

  describe('review', () => {
    it('approves or rejects a pending recharge', async () => {
      expect(await service.review(9, 10, 'approve')).toMatchObject({ status: 'completed' });
      expect(repo.review).toHaveBeenCalledWith(10, true, 9);
      expect(await service.review(9, 10, 'reject')).toMatchObject({ status: 'rejected' });
      expect(events.emit).toHaveBeenCalledWith('recharge:reviewed', expect.any(Object));
    });

    it('refuses a request that is not pending', async () => {
      repo.review.mockResolvedValue(null);
      await expect(service.review(9, 10, 'approve')).rejects.toMatchObject({ status: 409 });
    });

    it('rejects an unknown decision', async () => {
      await expect(service.review(9, 10, 'maybe')).rejects.toMatchObject({ status: 400 });
    });
  });

  describe('transfer', () => {
    const input = { email: 'RAFI@ruet.ac.bd', amount: 100, note: 'lunch money', password: 'secret1' };

    it('moves money after the password is confirmed', async () => {
      await service.transfer(1, input);
      expect(users.findByEmail).toHaveBeenCalledWith('rafi@ruet.ac.bd');
      expect(repo.transfer).toHaveBeenCalledWith(1, 2, 100, 'lunch money');
      expect(events.emit).toHaveBeenCalledWith('wallet:transferred', { from: sender, to: receiver, amount: 100 });
    });

    it('refuses a wrong password with 401', async () => {
      await expect(service.transfer(1, { ...input, password: 'nope' })).rejects.toMatchObject({ status: 401 });
      expect(repo.transfer).not.toHaveBeenCalled();
    });

    it('refuses an unknown recipient with 404', async () => {
      users.findByEmail.mockResolvedValue(undefined);
      await expect(service.transfer(1, input)).rejects.toMatchObject({ status: 404 });
    });

    it('refuses sending to yourself', async () => {
      users.findByEmail.mockResolvedValue(sender);
      await expect(service.transfer(1, input)).rejects.toMatchObject({ status: 400 });
    });

    it.each([[0], [-50], [10.5]])('refuses amount %j', async (amount) => {
      await expect(service.transfer(1, { ...input, amount })).rejects.toMatchObject({ status: 400 });
    });
  });

  describe('history', () => {
    it('passes valid filters and pages 15 rows at a time', async () => {
      repo.history.mockResolvedValue({ items: [{ id: 1 }], total: 31 });
      const h = await service.history(1, { type: 'meal', status: 'completed', from: '2026-11-01', to: '2026-11-30', page: '2' });
      expect(repo.history).toHaveBeenCalledWith(1, { type: 'meal', status: 'completed', from: '2026-11-01', to: '2026-11-30', limit: 15, offset: 15 });
      expect(h).toEqual({ items: [{ id: 1 }], page: 2, pages: 3 });
    });

    it('drops unknown filter values', async () => {
      await service.history(1, { type: 'bribe', status: 'x', from: 'yesterday', page: '-3' });
      expect(repo.history).toHaveBeenCalledWith(1, { type: undefined, status: undefined, from: undefined, to: undefined, limit: 15, offset: 0 });
    });
  });
});
