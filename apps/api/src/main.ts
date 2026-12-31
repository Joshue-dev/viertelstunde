import { Database } from '@viertelstunde/db';
import { createApp } from './app.js';
import { startMonitoring, stopMonitoring } from './monitoring.js';

// The Docker image sets NODE_ENV, so only the hosted API reports as production.
startMonitoring(
  process.env['SENTRY_DSN'],
  process.env['NODE_ENV'] === 'production' ? 'production' : 'development',
);

const url = process.env['DATABASE_URL'];
if (url === undefined || url === '') {
  throw new Error('DATABASE_URL is not set.');
}

const database = new Database(url);
const app = await createApp(database, { webProxySecret: process.env['WEB_PROXY_SECRET'] });
await app.listen(process.env['PORT'] ?? '8080', '0.0.0.0');

async function shutDown(): Promise<void> {
  await app.close();
  await database.close();
  await stopMonitoring();
}
process.once('SIGTERM', () => void shutDown());
process.once('SIGINT', () => void shutDown());
