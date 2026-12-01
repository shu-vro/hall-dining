import express from 'express';
import { errorHandler, authenticate } from './lib/http.js';
import { usersRouter } from './modules/users.js';

export function createApp({ services, tokenSecret }) {
  const app = express();
  app.use(express.json());
  const auth = authenticate(tokenSecret);

  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.use('/api/users', usersRouter(services.users, auth));

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
  app.use(errorHandler);
  return app;
}
