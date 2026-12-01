export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://dining:dining@localhost:5432/hall_dining',
  // Only for local development. Docker Compose and real deployments must set TOKEN_SECRET.
  tokenSecret: process.env.TOKEN_SECRET ?? 'dev-only-secret',
  tokenTtlHours: 12,
  // A day's meal can be changed until this many hours before the day starts (default: 10 PM the night before).
  mealCutoffHours: Number(process.env.MEAL_CUTOFF_HOURS ?? 2),
  billingStrategy: process.env.BILLING_STRATEGY ?? 'per-meal',
  fixedCharge: Number(process.env.FIXED_CHARGE ?? 300),
  staticDir: process.env.STATIC_DIR, // unset in development, where Vite serves the frontend

};
