import { Database, MarketPriceStore } from '@viertelstunde/db';
import { PgBoss } from 'pg-boss';
import { createQueues, type Log, registerWorkers } from './jobs.js';

function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`${name} is not set.`);
  }
  return value;
}

const log: Log = (level, entry) => {
  console.log(JSON.stringify({ level, time: new Date().toISOString(), ...entry }));
};

const boss = new PgBoss(requireEnv('JOBS_DATABASE_URL'));
const database = new Database(requireEnv('DATABASE_URL'));
const prices = new MarketPriceStore(requireEnv('PRICE_IMPORT_DATABASE_URL'));

boss.on('error', () => {
  log('error', { error_code: 'QUEUE_ERROR' });
});
await boss.start();
await createQueues(boss);
await registerWorkers({ boss, database, prices, log });

async function shutDown(): Promise<void> {
  await boss.stop();
  await Promise.all([database.close(), prices.close()]);
}
process.once('SIGTERM', () => void shutDown());
process.once('SIGINT', () => void shutDown());
