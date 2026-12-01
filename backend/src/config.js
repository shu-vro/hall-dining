export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://dining:dining@localhost:5432/hall_dining',
  // Only for local development. Docker Compose and real deployments must set TOKEN_SECRET.
  tokenSecret: process.env.TOKEN_SECRET ?? 'dev-only-secret',
  tokenTtlHours: 12,
  // Tokens for a date are sold until this many hours before the day starts (default: 10 PM the night before).
  // Rates, guest limit and minimum recharge live in the database so the manager can change them.
  mealCutoffHours: Number(process.env.MEAL_CUTOFF_HOURS ?? 2),
  staticDir: process.env.STATIC_DIR, // unset in development, where Vite serves the frontend
};
