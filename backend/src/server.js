import { createApp } from './app.js';
import { config } from './config.js';
import { getDb } from './db/index.js';
import { events } from './lib/events.js';
import { createUserRepo, createUserService } from './modules/users.js';
import { createMealRepo, createMealService } from './modules/meals.js';
import { createExpenseRepo, createExpenseService } from './modules/expenses.js';
import { createBillingRepo, createBillingService, createBillingStrategy } from './modules/billing.js';
import { createPaymentRepo, createPaymentService, CashGateway, BkashAdapter, FakeBkashClient } from './modules/payments.js';
import { createNoticeRepo, createNoticeService } from './modules/notices.js';
import { createActivityRepo, subscribeActivity } from './modules/activity.js';

const db = getDb();
const activityRepo = createActivityRepo(db);
subscribeActivity(events, activityRepo);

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
  notices: createNoticeService({ repo: createNoticeRepo(db), events }),
  activity: activityRepo,
};

const server = createApp({ services, tokenSecret: config.tokenSecret, staticDir: config.staticDir }).listen(config.port, () =>
  console.log(`API listening on :${config.port}`),
);

// Node runs as PID 1 in the container (no init process), so handle stop signals ourselves
// or `docker stop` waits 10 seconds and then kills the process.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
