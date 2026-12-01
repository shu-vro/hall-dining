import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cutoffFor, createMealService } from '../src/modules/meals.js';

describe('cutoffFor', () => {
  it('is 10 PM the night before with a 2 hour cutoff', () => {
    expect(cutoffFor('2026-12-05', 2)).toEqual(new Date(2026, 11, 4, 22, 0));
  });

  it('crosses month boundaries', () => {
    expect(cutoffFor('2027-01-01', 2)).toEqual(new Date(2026, 11, 31, 22, 0));
  });
});

describe('meal service', () => {
  let repo, events, now, service;
  beforeEach(() => {
    repo = { upsert: vi.fn(async (userId, date, isOn) => ({ userId, date, isOn })), listForUser: vi.fn() };
    events = { emit: vi.fn() };
    now = new Date(2026, 11, 4, 18, 0); // 4 Dec, 6 PM
    // The clock is injected so tests control "now" instead of depending on the real time.
    service = createMealService({ repo, events, clock: () => now, cutoffHours: 2 });
  });

  it('turns a meal on before the cutoff and announces it', async () => {
    const meal = await service.toggle(1, '2026-12-05', true);
    expect(meal).toEqual({ userId: 1, date: '2026-12-05', isOn: true });
    expect(repo.upsert).toHaveBeenCalledWith(1, '2026-12-05', true);
    expect(events.emit).toHaveBeenCalledWith('meal:toggled', { userId: 1, date: '2026-12-05', isOn: true });
  });

  it('refuses changes after the cutoff with 409', async () => {
    now = new Date(2026, 11, 4, 23, 0);
    await expect(service.toggle(1, '2026-12-05', false)).rejects.toMatchObject({ status: 409 });
    expect(repo.upsert).not.toHaveBeenCalled();
  });

  // Boundary values around 10 PM: one second before is allowed, exactly 10 PM is not.
  it('allows a change one second before the cutoff', async () => {
    now = new Date(2026, 11, 4, 21, 59, 59);
    await expect(service.toggle(1, '2026-12-05', true)).resolves.toBeDefined();
  });

  it('refuses a change exactly at the cutoff', async () => {
    now = new Date(2026, 11, 4, 22, 0, 0);
    await expect(service.toggle(1, '2026-12-05', true)).rejects.toMatchObject({ status: 409 });
  });

  it('refuses changes for a past day', async () => {
    await expect(service.toggle(1, '2026-12-01', true)).rejects.toMatchObject({ status: 409 });
  });

  it('validates the date and the on/off flag', async () => {
    await expect(service.toggle(1, 'tomorrow', true)).rejects.toMatchObject({ status: 400 });
    await expect(service.toggle(1, '2026-12-05', 'yes')).rejects.toMatchObject({ status: 400 });
  });

  it('lists a month of meals for a user', async () => {
    repo.listForUser.mockResolvedValue([{ date: '2026-12-05', isOn: true }]);
    expect(await service.listForMonth(1, '2026-12')).toHaveLength(1);
    expect(repo.listForUser).toHaveBeenCalledWith(1, '2026-12-01', '2027-01-01');
  });
});
