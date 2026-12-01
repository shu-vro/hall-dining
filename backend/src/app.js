import express from 'express';
import { errorHandler, authenticate } from './lib/http.js';
import { usersRouter } from './modules/users.js';
import { settingsRouter } from './modules/settings.js';
import { walletRouter } from './modules/wallet.js';
import { tokensRouter } from './modules/tokens.js';
import { expensesRouter } from './modules/expenses.js';
import { reportsRouter } from './modules/reports.js';
import { noticesRouter } from './modules/notices.js';
import { activityRouter } from './modules/activity.js';

// staticDir: the built frontend. In Docker the API serves it too, so no separate web server image is needed.
export function createApp({ services, tokenSecret, staticDir }) {
  const app = express();
  app.use(express.json());
  const auth = authenticate(tokenSecret);

  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.use('/api/users', usersRouter(services.users, auth));
  app.use('/api/settings', settingsRouter(services.settings, auth));
  app.use('/api/wallet', walletRouter(services.wallet, auth));
  app.use('/api/tokens', tokensRouter(services.tokens, auth));
  app.use('/api/expenses', expensesRouter(services.expenses, auth));
  app.use('/api/reports', reportsRouter(services.reports, auth));
  app.use('/api/notices', noticesRouter(services.notices, auth));
  app.use('/api/activity', activityRouter(services.activity, auth));

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
  if (staticDir) app.use(express.static(staticDir, { maxAge: '1h' }));
  app.use(errorHandler);
  return app;
}
