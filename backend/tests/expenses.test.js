import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createExpenseService } from '../src/modules/expenses.js';

describe('expense service', () => {
  let repo, events, service;
  beforeEach(() => {
    repo = { create: vi.fn(async (e) => ({ id: 1, ...e })), listBetween: vi.fn().mockResolvedValue([]) };
    events = { emit: vi.fn() };
    service = createExpenseService({ repo, events });
  });

  it('records a market expense for the manager and announces it', async () => {
    const expense = await service.add(9, { date: '2026-12-03', item: ' Rice 25kg ', amount: 1850 });
    expect(expense).toMatchObject({ item: 'Rice 25kg', amount: 1850, addedBy: 9 });
    expect(events.emit).toHaveBeenCalledWith('expense:added', expense);
  });

  it.each([
    [{ date: '2026-12-03', item: 'Rice', amount: 0 }],
    [{ date: '2026-12-03', item: 'Rice', amount: 12.5 }],
    [{ date: '2026-12-03', item: '', amount: 100 }],
    [{ date: 'yesterday', item: 'Rice', amount: 100 }],
  ])('rejects %j with 400', async (input) => {
    await expect(service.add(9, input)).rejects.toMatchObject({ status: 400 });
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('lists a month of expenses with the total', async () => {
    repo.listBetween.mockResolvedValue([{ amount: 1850 }, { amount: 420 }]);
    expect(await service.listForMonth('2026-12')).toEqual({ total: 2270, items: [{ amount: 1850 }, { amount: 420 }] });
    expect(repo.listBetween).toHaveBeenCalledWith('2026-12-01', '2027-01-01');
  });
});
