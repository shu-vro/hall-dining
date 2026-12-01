import { eq, inArray, asc } from 'drizzle-orm';
import { users, walletTransactions } from '../db/schema.js';
import { HttpError } from './http.js';

// Runs inside a database transaction: locks the member's wallet row, checks the balance,
// changes it and writes the matching ledger line. Every money movement goes through here,
// so the balance and the history can never disagree.
export async function moveMoney(tx, { userId, delta, type, method = 'wallet', note, reference, counterpartyId, reviewedBy }) {
  const [wallet] = await tx.select({ balance: users.balance }).from(users).where(eq(users.id, userId)).for('update');
  if (!wallet) throw new HttpError(404, 'Member not found');
  const balance = wallet.balance + delta;
  if (balance < 0) throw new HttpError(409, `Not enough balance: ৳${wallet.balance} available`);
  await tx.update(users).set({ balance }).where(eq(users.id, userId));
  const [entry] = await tx
    .insert(walletTransactions)
    .values({ userId, type, method, amount: Math.abs(delta), status: 'completed', balanceAfter: balance, note, reference, counterpartyId, reviewedBy })
    .returning();
  return entry;
}

// Locks several wallets in id order, so two transfers between the same pair can never deadlock.
export const lockWallets = (tx, ids) =>
  tx.select({ id: users.id }).from(users).where(inArray(users.id, ids)).orderBy(asc(users.id)).for('update');
