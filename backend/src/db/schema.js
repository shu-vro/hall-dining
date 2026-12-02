import { sql } from 'drizzle-orm';
import { pgTable, serial, text, integer, boolean, date, timestamp, unique, check } from 'drizzle-orm/pg-core';

// All money is whole taka (integers), so there is no floating-point rounding anywhere.

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    role: text('role').notNull().default('student'), // 'student' | 'manager'
    balance: integer('balance').notNull().default(0), // dining wallet
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  // Last line of defence: the database itself refuses a negative wallet.
  (t) => [check('balance_not_negative', sql`${t.balance} >= 0`)],
);

// One row (id = 1) holding the rates the manager can change.
export const settings = pgTable('settings', {
  id: integer('id').primaryKey().default(1),
  mealRate: integer('meal_rate').notNull().default(40), // per lunch or dinner
  guestRate: integer('guest_rate').notNull().default(50), // per guest meal
  guestDailyLimit: integer('guest_daily_limit').notNull().default(10), // guest coupons per date, whole hall
  minRecharge: integer('min_recharge').notNull().default(500),
});

export const fests = pgTable('fests', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  date: date('date').notNull().unique(),
  meal: text('meal').notNull(), // 'lunch' | 'dinner'
  price: integer('price').notNull(),
  createdBy: integer('created_by').notNull().references(() => users.id),
});

// A paid meal: kind 'regular' (own meal), 'guest' (coupon for a visitor) or 'fest'.
// The unique key enforces "one regular token and one guest coupon per member per date".
export const mealTokens = pgTable(
  'meal_tokens',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').notNull().references(() => users.id),
    date: date('date').notNull(),
    kind: text('kind').notNull(),
    lunch: boolean('lunch').notNull(),
    dinner: boolean('dinner').notNull(),
    festId: integer('fest_id').references(() => fests.id),
    amount: integer('amount').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.userId, t.date, t.kind)],
);

// Every change to a wallet, as in a bank statement.
export const walletTransactions = pgTable('wallet_transactions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id),
  type: text('type').notNull(), // recharge | meal | guest | fest | transfer_in | transfer_out
  method: text('method').notNull(), // wallet | offline | bkash
  amount: integer('amount').notNull(), // always positive; the type says which direction
  status: text('status').notNull(), // pending | completed | rejected
  balanceAfter: integer('balance_after'), // null while pending
  note: text('note'),
  reference: text('reference'),
  counterpartyId: integer('counterparty_id').references(() => users.id),
  reviewedBy: integer('reviewed_by').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const expenses = pgTable('expenses', {
  id: serial('id').primaryKey(),
  date: date('date').notNull(),
  item: text('item').notNull(),
  amount: integer('amount').notNull(),
  addedBy: integer('added_by').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const notices = pgTable('notices', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  postedBy: integer('posted_by').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const activity = pgTable('activity', {
  id: serial('id').primaryKey(),
  type: text('type').notNull(),
  message: text('message').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
