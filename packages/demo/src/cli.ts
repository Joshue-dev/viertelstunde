import { Database, MarketPriceStore, TenantAdmin } from '@viertelstunde/db';
import { handlePriceImport, ImportError, periodIntervals, PRICE_ZONE } from '@viertelstunde/imports';
import { SCENARIOS } from './scenarios.js';
import { seedScenario } from './seed.js';

function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') throw new Error(`${name} is not set.`);
  return value;
}

const admin = new TenantAdmin(requireEnv('MIGRATION_DATABASE_URL'));
const database = new Database(requireEnv('DATABASE_URL'));
const prices = new MarketPriceStore(requireEnv('PRICE_IMPORT_DATABASE_URL'));

try {
  const periods = new Map(
    SCENARIOS.flatMap(({ months }) => months.map(({ period }) => [period.first_day, period])),
  );
  for (const period of periods.values()) {
    const starts = periodIntervals(period);
    if ((await prices.countPrices(PRICE_ZONE, starts)) < starts.length) {
      const { inserted_count, source } = await handlePriceImport(prices, period);
      console.log(`Prices ${period.first_day} to ${period.last_day}: ${inserted_count} imported from ${source}`);
    }
  }
  for (const scenario of SCENARIOS) {
    console.log(`Demo ${scenario.slug}: ${await seedScenario(admin, database, scenario, PRICE_ZONE)}`);
  }
} catch (error) {
  if (!(error instanceof ImportError)) throw error;
  const cause = error.cause instanceof Error ? ` (${error.cause.message})` : '';
  console.error(`${error.code}: ${error.message}${cause} No demo was created. Try again later.`);
  process.exitCode = 1;
} finally {
  await Promise.all([admin.close(), database.close(), prices.close()]);
}
