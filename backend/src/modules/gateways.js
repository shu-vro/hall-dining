import { HttpError } from '../lib/http.js';

// Every online payment gateway the wallet uses has the same shape:
// pay({ amount, reference }) -> { transactionId }.

// Adapter: bKash's checkout API has its own method name, string amounts and status codes.
// This class wraps a bKash client so it looks like every other gateway.
export class BkashAdapter {
  constructor(client) {
    this.client = client;
  }

  async pay({ amount, reference }) {
    const res = await this.client.createPayment({
      amount: amount.toFixed(2),
      currency: 'BDT',
      intent: 'sale',
      merchantInvoiceNumber: reference,
    });
    if (res.transactionStatus !== 'Completed') throw new HttpError(402, `bKash payment failed: ${res.transactionStatus}`);
    return { transactionId: res.paymentID };
  }
}

// Stand-in for the real bKash client, which needs merchant credentials. It always succeeds.
export class FakeBkashClient {
  async createPayment({ merchantInvoiceNumber }) {
    return { paymentID: `BK-${merchantInvoiceNumber}`, transactionStatus: 'Completed' };
  }
}
