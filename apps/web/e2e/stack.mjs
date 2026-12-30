// Starts a throwaway database with both demos and the real API. Uses the built packages.
import process from 'node:process';
import { createApp } from '@viertelstunde/api/app';
import { Database, MarketPriceStore, TenantAdmin } from '@viertelstunde/db';
import { startTestDatabase } from '@viertelstunde/db/testing';
import { SCENARIOS, seedScenario } from '@viertelstunde/demo';
import { periodIntervals, PRICE_ZONE } from '@viertelstunde/imports';

// Invented, labelled as synthetic, and including negative prices.
const PRICES = ['40.10', '-5.25', '180.00', '95.50', '62.33'];

const { urls, stop } = await startTestDatabase();
const prices = new MarketPriceStore(urls.price_import);
await prices.importPrices(
  PRICE_ZONE,
  'Test',
  periodIntervals({ first_day: '2026-09-01', last_day: '2026-10-31' }).map((interval_start, index) => ({
    interval_start,
    eur_per_mwh: PRICES[index % PRICES.length],
    is_synthetic: true,
  })),
);
await prices.close();

const database = new Database(urls.app);
const admin = new TenantAdmin(urls.admin);
for (const scenario of SCENARIOS) await seedScenario(admin, database, scenario, PRICE_ZONE);
await admin.close();

const app = await createApp(database, { requestsPerMinute: 10_000 });
await app.listen(process.env.PORT, '127.0.0.1');

async function shutDown() {
  await app.close();
  await database.close();
  await stop();
  process.exit(0);
}
process.once('SIGTERM', () => void shutDown());
process.once('SIGINT', () => void shutDown());
