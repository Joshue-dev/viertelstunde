import { Database } from '@viertelstunde/db';
import { createApp } from './app.js';

const url = process.env['DATABASE_URL'];
if (url === undefined || url === '') {
  throw new Error('DATABASE_URL is not set.');
}

const database = new Database(url);
const app = await createApp(database);
await app.listen(process.env['PORT'] ?? '8080', '0.0.0.0');

async function shutDown(): Promise<void> {
  await app.close();
  await database.close();
}
process.once('SIGTERM', () => void shutDown());
process.once('SIGINT', () => void shutDown());
