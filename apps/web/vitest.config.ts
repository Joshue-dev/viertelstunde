import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname }, conditions: ['source'] },
  test: { include: ['test/**/*.test.ts'] },
});
