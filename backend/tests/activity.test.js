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
    ['meal:toggled', { userId: 3, date: '2026-12-05', isOn: false }, { type: 'meal', message: 'Member #3 turned off the meal for 2026-12-05' }],
    ['expense:added', { item: 'Rice 25kg', amount: 1850 }, { type: 'expense', message: 'Expense: Rice 25kg, ৳1850' }],
    ['notice:posted', { title: 'Feast on Friday' }, { type: 'notice', message: 'Notice: Feast on Friday' }],
    ['payment:recorded', { userId: 3, amount: 1500, method: 'bkash' }, { type: 'payment', message: 'Member #3 paid ৳1500 by bkash' }],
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
