import { describe, it, expect, vi } from 'vitest';
import { createSettingsService } from '../src/modules/settings.js';

const current = { mealRate: 40, guestRate: 50, guestDailyLimit: 10, minRecharge: 500 };

const setup = () => {
  const repo = { get: vi.fn().mockResolvedValue(current), update: vi.fn(async (v) => ({ ...current, ...v })) };
  const events = { emit: vi.fn() };
  return { repo, events, service: createSettingsService({ repo, events }) };
};

describe('settings service', () => {
  it('returns the current rates', async () => {
    expect(await setup().service.get()).toEqual(current);
  });

  it('lets the manager change some rates and announces it', async () => {
    const { repo, events, service } = setup();
    const updated = await service.update({ mealRate: 45 });
    expect(repo.update).toHaveBeenCalledWith({ mealRate: 45 });
    expect(updated.mealRate).toBe(45);
    expect(events.emit).toHaveBeenCalledWith('settings:changed', updated);
  });

  it('ignores fields that are not settings', async () => {
    const { repo, service } = setup();
    await service.update({ mealRate: 45, id: 7, role: 'manager' });
    expect(repo.update).toHaveBeenCalledWith({ mealRate: 45 });
  });

  it.each([[{ mealRate: 0 }], [{ guestRate: -5 }], [{ guestDailyLimit: 2.5 }], [{ minRecharge: '500' }], [{}]])(
    'rejects %j with 400',
    async (input) => {
      const { repo, service } = setup();
      await expect(service.update(input)).rejects.toMatchObject({ status: 400 });
      expect(repo.update).not.toHaveBeenCalled();
    },
  );
});
