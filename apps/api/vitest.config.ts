import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Use workspace sources, so tests never run against a stale build.
  resolve: { conditions: ['source', 'node'] },
  ssr: { resolve: { conditions: ['source', 'node'] } },
  test: {
    globalSetup: './test/global-setup.ts',
    testTimeout: 30_000,
    hookTimeout: 60_000,
    server: { deps: { inline: [/@viertelstunde/] } },
  },
});
