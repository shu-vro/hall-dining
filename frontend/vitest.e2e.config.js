import { defineConfig } from 'vitest/config';

// End-to-end tests need the whole stack running (docker compose up) and Chrome installed.
export default defineConfig({
  test: {
    include: ['e2e/**/*.e2e.test.js'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
