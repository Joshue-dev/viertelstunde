import { defineConfig } from '@playwright/test';

const API_PORT = 18099;
const WEB_PORT = 18100;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 3,
  forbidOnly: process.env['CI'] !== undefined,
  reporter: 'list',
  use: { baseURL: `http://localhost:${WEB_PORT}`, trace: 'retain-on-failure' },
  webServer: [
    {
      command: 'node e2e/stack.mjs',
      env: { PORT: String(API_PORT) },
      url: `http://127.0.0.1:${API_PORT}/health`,
      timeout: 90_000,
      // Lets the script stop its database container.
      gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
    },
    {
      command: `node node_modules/next/dist/bin/next start -p ${WEB_PORT}`,
      env: { API_URL: `http://127.0.0.1:${API_PORT}` },
      url: `http://localhost:${WEB_PORT}`,
    },
  ],
});
