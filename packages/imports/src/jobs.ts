import { type BillingPeriod, type MeterReading } from '@viertelstunde/engine';
import { type Database, DataError, type MarketPriceStore } from '@viertelstunde/db';
import type { PgBoss } from 'pg-boss';
import { ImportError } from './errors.js';
import { fetchDayAheadPrices, type PriceSource } from './market-prices.js';
import { type Fetch, PRICE_SOURCE_CREDIT, PRICE_ZONE } from './price-source.js';

export const PRICE_QUEUE = 'import-market-prices';
export const READING_QUEUE = 'import-meter-readings';

/** One 31-day month has at most 2,980 intervals. */
export const MAX_READINGS_PER_JOB = 3_000;
export const MAX_PRICE_DAYS_PER_JOB = 31;

export interface ReadingImportJob {
  tenant_id: string;
  contract_id: string;
  readings: MeterReading[];
}

const RETRIES = { retryLimit: 3, retryDelay: 60, retryBackoff: true, expireInSeconds: 120 };

export async function createQueues(boss: PgBoss): Promise<void> {
  // One import can make up to eight requests of at most 20 seconds each.
  await boss.createQueue(PRICE_QUEUE, { ...RETRIES, expireInSeconds: 300 });
  await boss.createQueue(READING_QUEUE, RETRIES);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isReading(value: unknown): value is MeterReading {
  return (
    isRecord(value) &&
    typeof value['interval_start'] === 'string' &&
    typeof value['recorded_at'] === 'string' &&
    typeof value['usage_kwh'] === 'string' &&
    /^\d{1,9}(\.\d{1,10})?$/.test(value['usage_kwh']) &&
    (value['status'] === 'final' || value['status'] === 'preliminary') &&
    typeof value['is_synthetic'] === 'boolean'
  );
}

function parseReadingJob(data: unknown): ReadingImportJob {
  if (!isRecord(data) || typeof data['tenant_id'] !== 'string') {
    throw new DataError('TENANT_REQUIRED', 'The job has no tenant.');
  }
  const { tenant_id, contract_id, readings } = data;
  if (
    typeof contract_id !== 'string' ||
    !Array.isArray(readings) ||
    readings.length === 0 ||
    readings.length > MAX_READINGS_PER_JOB ||
    !readings.every(isReading)
  ) {
    throw new ImportError('INVALID_JOB', 'The reading import job is malformed.');
  }
  return { tenant_id, contract_id, readings };
}

function parsePriceJob(data: unknown): BillingPeriod {
  const isDay = (value: unknown): value is string =>
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
  if (isRecord(data) && isDay(data['first_day']) && isDay(data['last_day'])) {
    const { first_day, last_day } = data;
    const days = (Date.parse(last_day) - Date.parse(first_day)) / (24 * 60 * 60 * 1000) + 1;
    if (days >= 1 && days <= MAX_PRICE_DAYS_PER_JOB) {
      return { first_day, last_day };
    }
  }
  throw new ImportError('INVALID_JOB', 'The price import job is malformed.');
}

/** The store sets the tenant context and checks that the contract belongs to the tenant. */
export async function handleReadingImport(
  database: Database,
  data: unknown,
): Promise<{ inserted_count: number }> {
  const job = parseReadingJob(data);
  return database.forTenant(job.tenant_id).importReadings(job.contract_id, job.readings);
}

export async function handlePriceImport(
  prices: MarketPriceStore,
  data: unknown,
  fetchImpl?: Fetch,
): Promise<{ inserted_count: number; source: PriceSource }> {
  const period = parsePriceJob(data);
  const { source, prices: rows } = await fetchDayAheadPrices(period, fetchImpl);
  return { ...(await prices.importPrices(PRICE_ZONE, PRICE_SOURCE_CREDIT, rows)), source };
}

export async function enqueueReadingImport(boss: PgBoss, job: ReadingImportJob): Promise<string | null> {
  return boss.send(READING_QUEUE, parseReadingJob(job));
}

export async function enqueuePriceImport(boss: PgBoss, period: BillingPeriod): Promise<string | null> {
  return boss.send(PRICE_QUEUE, parsePriceJob(period));
}

export type Log = (level: 'info' | 'error', entry: Record<string, string | number | null>) => void;

export interface WorkerDependencies {
  boss: PgBoss;
  database: Database;
  prices: MarketPriceStore;
  log: Log;
  fetchImpl?: Fetch;
  pollingIntervalSeconds?: number;
}

function errorCode(error: unknown): string {
  return error instanceof ImportError || error instanceof DataError ? error.code : 'UNEXPECTED';
}

export async function registerWorkers(dependencies: WorkerDependencies): Promise<void> {
  const { boss, database, prices, log, fetchImpl, pollingIntervalSeconds = 2 } = dependencies;
  const options = { batchSize: 1, pollingIntervalSeconds };

  const run = async (
    job: { id: string; name: string; data: unknown },
    handle: () => Promise<{ inserted_count: number; source?: PriceSource }>,
  ) => {
    const tenant = isRecord(job.data) ? job.data['tenant_id'] : null;
    const context = {
      queue: job.name,
      job_id: job.id,
      tenant_id: typeof tenant === 'string' ? tenant : null,
    };
    try {
      const result = await handle();
      log('info', { ...context, ...result });
      return result;
    } catch (error) {
      // Log the code only: driver messages can contain row values.
      log('error', { ...context, error_code: errorCode(error) });
      throw error;
    }
  };

  await boss.work(READING_QUEUE, options, async (jobs: { id: string; name: string; data: unknown }[]) => {
    for (const job of jobs) await run(job, () => handleReadingImport(database, job.data));
  });
  await boss.work(PRICE_QUEUE, options, async (jobs: { id: string; name: string; data: unknown }[]) => {
    for (const job of jobs) await run(job, () => handlePriceImport(prices, job.data, fetchImpl));
  });
}
