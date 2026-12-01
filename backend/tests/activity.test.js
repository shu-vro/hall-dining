import { describe, it, expect, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { subscribeActivity } from '../src/modules/activity.js';

describe('activity log (observer)', () => {
  const setup = () => {
    const events = new EventEmitter();
    const repo = { add: vi.fn().mockResolvedValue({}) };
    subscribeActivity(events, repo);
    return { events, repo };
  };

  it.each([
    ['token:purchased', { userId: 3, kind: 'regular', date: '2026-12-05', lunch: true, dinner: true, amount: 80 }, { type: 'token', message: 'Member #3 bought a regular token for 2026-12-05 (lunch + dinner), ৳80' }],
    ['recharge:requested', { userId: 3, amount: 1000 }, { type: 'recharge', message: 'Member #3 asked for an offline recharge of ৳1000' }],
    ['recharge:reviewed', { id: 12, status: 'completed' }, { type: 'recharge', message: 'Recharge #12 approved' }],
    ['recharge:reviewed', { id: 13, status: 'rejected' }, { type: 'recharge', message: 'Recharge #13 rejected' }],
    ['wallet:recharged', { userId: 3, amount: 500, method: 'bkash' }, { type: 'recharge', message: 'Member #3 recharged ৳500 by bkash' }],
    ['wallet:transferred', { from: { name: 'Nila' }, to: { name: 'Rafi' }, amount: 100 }, { type: 'transfer', message: 'Nila sent ৳100 to Rafi' }],
    ['fest:created', { name: 'Mega Fest', date: '2026-12-20', price: 500 }, { type: 'fest', message: 'Fest scheduled: Mega Fest on 2026-12-20, ৳500' }],
    ['settings:changed', { mealRate: 45, guestRate: 50 }, { type: 'settings', message: 'Rates set: meal ৳45, guest ৳50' }],
    ['expense:added', { item: 'Rice 25kg', amount: 1850 }, { type: 'expense', message: 'Expense: Rice 25kg, ৳1850' }],
    ['notice:posted', { title: 'Feast on Friday' }, { type: 'notice', message: 'Notice: Feast on Friday' }],
  ])('records %s', (event, payload, expected) => {
    const { events, repo } = setup();
    events.emit(event, payload);
    expect(repo.add).toHaveBeenCalledWith(expected);
  });

  it('does not crash the publisher when saving fails', async () => {
    const { events, repo } = setup();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    repo.add.mockRejectedValue(new Error('db down'));
    expect(() => events.emit('notice:posted', { title: 'x' })).not.toThrow();
    await vi.waitFor(() => expect(error).toHaveBeenCalled());
  });
});
