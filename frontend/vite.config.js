import { defineConfig } from 'vite';

const proxy = { '/api': process.env.API_URL ?? 'http://localhost:3000' };

export default defineConfig({
  server: { proxy },
  preview: { proxy },
  test: {
    include: ['tests/**/*.test.js'],
    coverage: { include: ['src/api.js', 'src/format.js'] },
  },
});
