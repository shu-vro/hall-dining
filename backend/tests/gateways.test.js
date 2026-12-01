import { describe, it, expect, vi } from 'vitest';
import { BkashAdapter, FakeBkashClient } from '../src/modules/gateways.js';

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

  it('works with the sandbox client used in this project', async () => {
    expect(await new BkashAdapter(new FakeBkashClient()).pay({ amount: 500, reference: 'HD-7' })).toEqual({ transactionId: 'BK-HD-7' });
  });
});
