import { createApp } from './app.js';
import { config } from './config.js';
import { getDb } from './db/index.js';
import { createUserRepo, createUserService } from './modules/users.js';

const db = getDb();

const services = {
  users: createUserService({ repo: createUserRepo(db), tokenSecret: config.tokenSecret, tokenTtlHours: config.tokenTtlHours }),
};

createApp({ services, tokenSecret: config.tokenSecret }).listen(config.port, () =>
  console.log(`API listening on :${config.port}`),
);
