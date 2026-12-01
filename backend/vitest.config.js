import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.js'],
    coverage: {
      include: ['src/**/*.js'],
      // Wiring files that only connect real infrastructure; covered by the Selenium end-to-end test instead.
      exclude: ['src/server.js', 'src/db/**'],
      reporter: ['text', 'html'],
    },
  },
});
