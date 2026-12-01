import { pgTable, serial, text, integer, boolean, date, timestamp, unique } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').notNull().default('student'), // 'student' | 'manager'
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const meals = pgTable(
  'meals',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').notNull().references(() => users.id),
    date: date('date').notNull(),
    isOn: boolean('is_on').notNull().default(true),
  },
  (t) => [unique().on(t.userId, t.date)],
);

// Amounts are whole taka, so no floating-point money in the database.
export const expenses = pgTable('expenses', {
  id: serial('id').primaryKey(),
  date: date('date').notNull(),
  item: text('item').notNull(),
  amount: integer('amount').notNull(),
  addedBy: integer('added_by').notNull().references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id),
  month: text('month').notNull(), // YYYY-MM
  amount: integer('amount').notNull(),
  method: text('method').notNull(),
  transactionId: text('transaction_id').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const notices = pgTable('notices', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  postedBy: integer('posted_by').notNull().references(() => users.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const activity = pgTable('activity', {
  id: serial('id').primaryKey(),
  type: text('type').notNull(),
  message: text('message').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});
