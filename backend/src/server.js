import { createApp } from './app.js';
import { config } from './config.js';
import { getDb } from './db/index.js';
import { events } from './lib/events.js';
import { createUserRepo, createUserService } from './modules/users.js';
import { createMealRepo, createMealService } from './modules/meals.js';
import { createExpenseRepo, createExpenseService } from './modules/expenses.js';
import { createBillingRepo, createBillingService, createBillingStrategy } from './modules/billing.js';
import { createPaymentRepo, createPaymentService, CashGateway, BkashAdapter, FakeBkashClient } from './modules/payments.js';

const db = getDb();

const services = {
  users: createUserService({ repo: createUserRepo(db), tokenSecret: config.tokenSecret, tokenTtlHours: config.tokenTtlHours }),
  meals: createMealService({ repo: createMealRepo(db), events, cutoffHours: config.mealCutoffHours }),
  expenses: createExpenseService({ repo: createExpenseRepo(db), events }),
  billing: createBillingService({
    repo: createBillingRepo(db),
    strategy: createBillingStrategy(config.billingStrategy, { fixedCharge: config.fixedCharge }),
  }),
  payments: createPaymentService({
    repo: createPaymentRepo(db),
    events,
    gateways: { cash: new CashGateway(), bkash: new BkashAdapter(new FakeBkashClient()) },
  }),
};

createApp({ services, tokenSecret: config.tokenSecret }).listen(config.port, () =>
  console.log(`API listening on :${config.port}`),
);
