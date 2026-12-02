import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.js',
  out: './drizzle',
  // Used by `npm run db:migrate` when Postgres runs outside Docker.
  dbCredentials: { url: process.env.DATABASE_URL ?? 'postgres://dining:dining@localhost:5432/hall_dining' },
});
