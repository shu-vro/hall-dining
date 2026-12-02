import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createTokenService } from '../src/modules/tokens.js';

const rates = { mealRate: 40, guestRate: 50, guestDailyLimit: 10, minRecharge: 500 };

describe('token service', () => {
  let repo, events, now, service;
  beforeEach(() => {
    repo = {
      purchase: vi.fn(async (t) => ({ id: 1, ...t })),
      tokensForUserOn: vi.fn().mockResolvedValue([]),
      guestCount: vi.fn().mockResolvedValue(3),
      upcomingFests: vi.fn().mockResolvedValue([]),
      findFest: vi.fn(),
      createFest: vi.fn(async (f) => ({ id: 5, ...f })),
      listForUser: vi.fn(),
      kitchenCount: vi.fn(),
      soldBetween: vi.fn(),
    };
    events = { emit: vi.fn() };
    now = new Date(2026, 11, 2, 18, 0); // 2 Dec, 6 PM; tomorrow is 3 Dec
    const settings = { get: vi.fn().mockResolvedValue(rates) };
    service = createTokenService({ repo, settings, events, clock: () => now, cutoffHours: 2 });
  });

  describe('regular meal token', () => {
    it('buys lunch and dinner for tomorrow at the meal rate and announces it', async () => {
      const token = await service.buy(4, 'regular', { meal: 'both' });
      expect(repo.purchase).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 4, date: '2026-12-03', kind: 'regular', lunch: true, dinner: true, amount: 80 }),
      );
      expect(events.emit).toHaveBeenCalledWith('token:purchased', token);
    });

    it('charges one meal for lunch only', async () => {
      await service.buy(4, 'regular', { meal: 'lunch' });
      expect(repo.purchase).toHaveBeenCalledWith(expect.objectContaining({ lunch: true, dinner: false, amount: 40 }));
    });

    // Boundary: 21:59:59 is allowed, 22:00:00 is not.
    it('sells one second before the 10 PM cutoff', async () => {
      now = new Date(2026, 11, 2, 21, 59, 59);
      await expect(service.buy(4, 'regular', { meal: 'dinner' })).resolves.toBeDefined();
    });

    it('stops selling exactly at the cutoff', async () => {
      now = new Date(2026, 11, 2, 22, 0, 0);
      await expect(service.buy(4, 'regular', { meal: 'dinner' })).rejects.toMatchObject({ status: 409 });
      expect(repo.purchase).not.toHaveBeenCalled();
    });

    it('rejects a bad meal choice', async () => {
      await expect(service.buy(4, 'regular', { meal: 'breakfast' })).rejects.toMatchObject({ status: 400 });
    });

    it('passes through "not enough balance" from the ledger', async () => {
      repo.purchase.mockRejectedValue(Object.assign(new Error('Not enough balance'), { status: 409 }));
      await expect(service.buy(4, 'regular', { meal: 'both' })).rejects.toMatchObject({ status: 409 });
      expect(events.emit).not.toHaveBeenCalled();
    });
  });

  describe('guest coupon', () => {
    it('uses the guest rate and passes the hall-wide limit to the repository', async () => {
      await service.buy(4, 'guest', { meal: 'both' });
      expect(repo.purchase).toHaveBeenCalledWith(expect.objectContaining({ kind: 'guest', amount: 100, guestLimit: 10 }));
    });
  });

  describe('fest coupon', () => {
    const fest = { id: 5, name: 'Mini Fest', date: '2026-12-03', meal: 'dinner', price: 80 };

    it('sells on the day before the fest at the fest price', async () => {
      repo.findFest.mockResolvedValue(fest);
      await service.buy(4, 'fest', { festId: 5 });
      expect(repo.purchase).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'fest', date: '2026-12-03', festId: 5, lunch: false, dinner: true, amount: 80 }),
      );
    });

    it('does not sell earlier than the day before', async () => {
      repo.findFest.mockResolvedValue({ ...fest, date: '2026-12-10' });
      await expect(service.buy(4, 'fest', { festId: 5 })).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/2026-12-09/) });
    });

    it('returns 404 for an unknown fest', async () => {
      repo.findFest.mockResolvedValue(undefined);
      await expect(service.buy(4, 'fest', { festId: 99 })).rejects.toMatchObject({ status: 404 });
    });
  });

  it('rejects an unknown kind', async () => {
    await expect(service.buy(4, 'buffet', {})).rejects.toMatchObject({ status: 400 });
  });

  describe('status', () => {
    it('describes tomorrow: rates, what I hold, guest coupons left and fests', async () => {
      repo.tokensForUserOn.mockResolvedValue([{ kind: 'regular', lunch: true, dinner: true }]);
      repo.upcomingFests.mockResolvedValue([
        { id: 5, name: 'Mini Fest', date: '2026-12-03', meal: 'dinner', price: 80, bought: false },
        { id: 6, name: 'Mega Fest', date: '2026-12-20', meal: 'dinner', price: 500, bought: false },
      ]);
      const s = await service.status(4);
      expect(s).toMatchObject({ date: '2026-12-03', open: true, mealRate: 40, guestRate: 50, guestAvailable: 7, guestLimit: 10 });
      expect(s.regular).toMatchObject({ lunch: true, dinner: true });
      expect(s.guest).toBeNull();
      expect(s.fests.map((f) => [f.name, f.opensOn, f.canBuy])).toEqual([
        ['Mini Fest', '2026-12-02', true],
        ['Mega Fest', '2026-12-19', false],
      ]);
    });

    it('shows the sale as closed after the cutoff', async () => {
      now = new Date(2026, 11, 2, 23, 0);
      expect((await service.status(4)).open).toBe(false);
    });
  });

  describe('fests (manager)', () => {
    it('creates a fest in the future and announces it', async () => {
      const f = await service.createFest(9, { name: ' Mega Fest ', date: '2026-12-20', meal: 'dinner', price: 500 });
      expect(repo.createFest).toHaveBeenCalledWith({ name: 'Mega Fest', date: '2026-12-20', meal: 'dinner', price: 500, createdBy: 9 });
      expect(events.emit).toHaveBeenCalledWith('fest:created', f);
    });

    it.each([
      [{ name: '', date: '2026-12-20', meal: 'dinner', price: 500 }],
      [{ name: 'Fest', date: '2026-12-02', meal: 'dinner', price: 500 }],
      [{ name: 'Fest', date: '2026-12-20', meal: 'breakfast', price: 500 }],
      [{ name: 'Fest', date: '2026-12-20', meal: 'dinner', price: 0 }],
    ])('rejects %j with 400', async (input) => {
      await expect(service.createFest(9, input)).rejects.toMatchObject({ status: 400 });
    });
  });

  describe('kitchen count (manager)', () => {
    it('adds members, guests and fest diners per meal', async () => {
      repo.kitchenCount.mockResolvedValue([
        { kind: 'regular', lunch: 120, dinner: 140 },
        { kind: 'guest', lunch: 3, dinner: 5 },
        { kind: 'fest', lunch: 0, dinner: 90 },
      ]);
      expect(await service.kitchen('2026-12-03')).toEqual({
        date: '2026-12-03',
        lunch: { members: 120, guests: 3, fest: 0, total: 123 },
        dinner: { members: 140, guests: 5, fest: 90, total: 235 },
      });
    });

    it('defaults to tomorrow and validates the date', async () => {
      repo.kitchenCount.mockResolvedValue([]);
      expect((await service.kitchen()).date).toBe('2026-12-03');
      await expect(service.kitchen('soon')).rejects.toMatchObject({ status: 400 });
    });
  });

  describe("today's tokens (manager)", () => {
    const sold = [
      { id: 7, name: 'Nila', email: 'n@ruet.ac.bd', kind: 'regular', date: '2026-12-03', lunch: true, dinner: true, amount: 80, createdAt: new Date() },
      { id: 8, name: 'Rafi', email: 'r@ruet.ac.bd', kind: 'guest', date: '2026-12-03', lunch: false, dinner: true, amount: 50, createdAt: new Date() },
    ];

    it('lists tokens bought today with the buyer and totals', async () => {
      repo.soldBetween.mockResolvedValue(sold);
      const result = await service.sold();
      expect(repo.soldBetween).toHaveBeenCalledWith(new Date(2026, 11, 2), new Date(2026, 11, 3));
      expect(result).toEqual({ date: '2026-12-02', count: 2, total: 130, items: sold });
    });

    it('takes another day and validates it', async () => {
      repo.soldBetween.mockResolvedValue([]);
      expect(await service.sold('2026-12-01')).toEqual({ date: '2026-12-01', count: 0, total: 0, items: [] });
      await expect(service.sold('yesterday')).rejects.toMatchObject({ status: 400 });
    });
  });
});
