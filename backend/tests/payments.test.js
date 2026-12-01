import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CashGateway, BkashAdapter, createPaymentService } from '../src/modules/payments.js';

describe('BkashAdapter', () => {
  it('translates our pay() call into the bKash createPayment() call', async () => {
    // The bKash client is mocked: no network call and no real money involved.
    const client = { createPayment: vi.fn().mockResolvedValue({ paymentID: 'TR0011', transactionStatus: 'Completed' }) };
    const result = await new BkashAdapter(client).pay({ amount: 1500, reference: 'HD-1' });

    expect(client.createPayment).toHaveBeenCalledWith({
      amount: '1500.00',
      currency: 'BDT',
      intent: 'sale',
      merchantInvoiceNumber: 'HD-1',
    });
    expect(result).toEqual({ transactionId: 'TR0011' });
  });

  it('turns a failed bKash status into a 402 error', async () => {
    const client = { createPayment: vi.fn().mockResolvedValue({ transactionStatus: 'Failed' }) };
    await expect(new BkashAdapter(client).pay({ amount: 10, reference: 'x' })).rejects.toMatchObject({ status: 402 });
  });
});

describe('CashGateway', () => {
  it('uses the reference as the receipt number', async () => {
    expect(await new CashGateway().pay({ amount: 10, reference: 'HD-1' })).toEqual({ transactionId: 'CASH-HD-1' });
  });
});

describe('payment service', () => {
  let repo, gateway, events, service;
  beforeEach(() => {
    repo = { create: vi.fn(async (p) => ({ id: 1, ...p })), listForUser: vi.fn() };
    gateway = { pay: vi.fn().mockResolvedValue({ transactionId: 'T1' }) };
    events = { emit: vi.fn() };
    service = createPaymentService({ repo, events, gateways: { bkash: gateway } });
  });

  it('charges through the chosen gateway, saves and announces the payment', async () => {
    const payment = await service.pay(4, { month: '2026-12', amount: 1500, method: 'bkash' });
    expect(gateway.pay).toHaveBeenCalledWith({ amount: 1500, reference: expect.stringMatching(/^HD-4-2026-12-/) });
    expect(payment).toMatchObject({ userId: 4, month: '2026-12', amount: 1500, method: 'bkash', transactionId: 'T1' });
    expect(events.emit).toHaveBeenCalledWith('payment:recorded', payment);
  });

  it('saves nothing when the gateway fails', async () => {
    gateway.pay.mockRejectedValue(new Error('network down'));
    await expect(service.pay(4, { month: '2026-12', amount: 1500, method: 'bkash' })).rejects.toThrow('network down');
    expect(repo.create).not.toHaveBeenCalled();
  });

  it.each([
    [4, { month: '2026-12', amount: 1500, method: 'paypal' }],
    [4, { month: '2026-12', amount: -5, method: 'bkash' }],
    [4, { month: 'december', amount: 100, method: 'bkash' }],
    [NaN, { month: '2026-12', amount: 100, method: 'bkash' }],
  ])('rejects user %s paying %j with 400', async (userId, input) => {
    await expect(service.pay(userId, input)).rejects.toMatchObject({ status: 400 });
    expect(gateway.pay).not.toHaveBeenCalled();
  });
});
