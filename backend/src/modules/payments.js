import { Router } from 'express';
import { eq, desc } from 'drizzle-orm';
import { payments } from '../db/schema.js';
import { HttpError } from '../lib/http.js';
import { monthRange } from '../lib/dates.js';

// Every gateway the service uses has the same shape: pay({ amount, reference }) -> { transactionId }.

export class CashGateway {
  async pay({ reference }) {
    return { transactionId: `CASH-${reference}` };
  }
}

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

export function createPaymentRepo(db) {
  return {
    create: async (payment) => (await db.insert(payments).values(payment).returning())[0],
    listForUser: (userId) =>
      db.select().from(payments).where(eq(payments.userId, userId)).orderBy(desc(payments.createdAt)),
  };
}

export function createPaymentService({ repo, gateways, events }) {
  return {
    async pay(userId, { month, amount, method }) {
      monthRange(month);
      if (!Number.isInteger(userId)) throw new HttpError(400, 'A valid member is required');
      if (!Number.isInteger(amount) || amount <= 0) throw new HttpError(400, 'Amount must be a positive whole number of taka');
      const gateway = gateways[method];
      if (!gateway) throw new HttpError(400, `Unknown payment method: ${method}`);

      const reference = `HD-${userId}-${month}-${Date.now()}`;
      const { transactionId } = await gateway.pay({ amount, reference });
      const payment = await repo.create({ userId, month, amount, method, transactionId });
      events?.emit('payment:recorded', payment);
      return payment;
    },

    listForUser: (userId) => repo.listForUser(userId),
  };
}

export function paymentsRouter(service, auth) {
  const r = Router();
  r.use(auth);
  r.get('/', async (req, res) => res.json(await service.listForUser(req.user.id)));
  r.post('/', async (req, res) => {
    const body = req.body ?? {};
    let userId = req.user.id;
    // Cash is handed to the manager, so only the manager can record it, on behalf of a member.
    if (body.method === 'cash') {
      if (req.user.role !== 'manager') throw new HttpError(403, 'Only the manager can record cash payments');
      userId = Number(body.userId);
    }
    res.status(201).json(await service.pay(userId, body));
  });
  return r;
}
