import { createApp } from './app.js';
import { config } from './config.js';
import { getDb } from './db/index.js';
import { events } from './lib/events.js';
import { createUserRepo, createUserService } from './modules/users.js';
import { createSettingsRepo, createSettingsService } from './modules/settings.js';
import { createWalletRepo, createWalletService } from './modules/wallet.js';
import { createTokenRepo, createTokenService } from './modules/tokens.js';
import { BkashAdapter, FakeBkashClient } from './modules/gateways.js';
import { createExpenseRepo, createExpenseService } from './modules/expenses.js';
import { createReportRepo, createReportService } from './modules/reports.js';
import { createNoticeRepo, createNoticeService } from './modules/notices.js';
import { createActivityRepo, subscribeActivity } from './modules/activity.js';

const db = getDb();
const activityRepo = createActivityRepo(db);
subscribeActivity(events, activityRepo);

const userRepo = createUserRepo(db);
const settings = createSettingsService({ repo: createSettingsRepo(db), events });

const services = {
  users: createUserService({ repo: userRepo, tokenSecret: config.tokenSecret, tokenTtlHours: config.tokenTtlHours }),
  settings,
  wallet: createWalletService({
    repo: createWalletRepo(db),
    users: userRepo,
    settings,
    gateways: { bkash: new BkashAdapter(new FakeBkashClient()) },
    events,
  }),
  tokens: createTokenService({ repo: createTokenRepo(db), settings, events, cutoffHours: config.mealCutoffHours }),
  expenses: createExpenseService({ repo: createExpenseRepo(db), events }),
  reports: createReportService({ repo: createReportRepo(db) }),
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
