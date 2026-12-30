import { randomUUID } from 'node:crypto';
import { billingDayIntervals, type MeterReading } from '@viertelstunde/engine';
import { Database, MarketPriceStore } from '@viertelstunde/db';
import { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import {
  createQueues,
  enqueuePriceImport,
  enqueueReadingImport,
  type Log,
  READING_QUEUE,
  registerWorkers,
} from '../src/jobs.js';
import { PRICE_ZONE } from '../src/price-source.js';
import { priceResponse } from './helpers.js';

const DAY = '2026-02-10';
const period = { first_day: DAY, last_day: DAY };

function readings(usage_kwh: string): MeterReading[] {
  return billingDayIntervals(DAY).map((interval_start) => ({
    interval_start,
    usage_kwh,
    status: 'final',
    recorded_at: '2026-03-01T00:00:00.000Z',
    is_synthetic: true,
  }));
}

describe('import jobs', () => {
  const log = vi.fn<Log>();
  let boss: PgBoss;
  let database: Database;
  let prices: MarketPriceStore;
  const tenants: { tenant_id: string; contract_id: string }[] = [];

  beforeAll(async () => {
    const urls = inject('urls');
    boss = new PgBoss(urls.admin);
    await boss.start();
    await createQueues(boss);
    database = new Database(urls.app);
    prices = new MarketPriceStore(urls.price_import);
    for (let index = 0; index < 2; index += 1) {
      const tenant_id = randomUUID();
      await boss
        .getDb()
        .executeSql('INSERT INTO public.tenant (id, slug, name) VALUES ($1, $2, $3)', [
          tenant_id,
          tenant_id,
          'Test',
        ]);
      const contract_id = await database
        .forTenant(tenant_id)
        .createContract({ reference: 'C-1', price_zone: PRICE_ZONE, is_synthetic: true });
      tenants.push({ tenant_id, contract_id });
    }
    await registerWorkers({
      boss,
      database,
      prices,
      log,
      fetchImpl: () => Promise.resolve(new Response(priceResponse(period))),
      pollingIntervalSeconds: 0.5,
    });
  });

  afterAll(async () => {
    await boss.stop({ graceful: false });
    await Promise.all([database.close(), prices.close()]);
  });

  function tenant(index: number) {
    const found = tenants[index];
    if (found === undefined) throw new Error('Missing tenant.');
    return found;
  }

  async function outcome(jobId: string | null) {
    return vi.waitFor(
      () => {
        const call = log.mock.calls.find(([, entry]) => entry['job_id'] === jobId);
        if (call === undefined) throw new Error('The job has not finished.');
        return { level: call[0], ...call[1] };
      },
      { timeout: 15_000, interval: 100 },
    );
  }

  async function storedUsage(index: number): Promise<string[]> {
    const { tenant_id, contract_id } = tenant(index);
    const input = await database.forTenant(tenant_id).loadStatementInput({
      contract_id,
      period,
      as_of: '2026-04-01T00:00:00Z',
      invoice_id: null,
    });
    return [...new Set(input.readings.map(({ usage_kwh }) => usage_kwh))];
  }

  it('imports prices once, however often the job runs', async () => {
    const first = await outcome(await enqueuePriceImport(boss, period));
    expect(first).toMatchObject({ level: 'info', tenant_id: null, inserted_count: 96, source: 'energy-charts' });
    const second = await outcome(await enqueuePriceImport(boss, period));
    expect(second).toMatchObject({ level: 'info', inserted_count: 0 });
  });

  it('imports readings for the tenant in the job only', async () => {
    const jobs = await Promise.all([
      enqueueReadingImport(boss, { ...tenant(0), readings: readings('1') }),
      enqueueReadingImport(boss, { ...tenant(1), readings: readings('2') }),
    ]);
    for (const [index, id] of jobs.entries()) {
      expect(await outcome(id)).toMatchObject({
        level: 'info',
        tenant_id: tenant(index).tenant_id,
        inserted_count: 96,
      });
    }
    expect(await storedUsage(0)).toEqual(['1.0000000000']);
    expect(await storedUsage(1)).toEqual(['2.0000000000']);
  });

  it('rejects a job that names another tenant’s contract', async () => {
    const id = await enqueueReadingImport(boss, {
      tenant_id: tenant(0).tenant_id,
      contract_id: tenant(1).contract_id,
      readings: readings('9').map((row) => ({ ...row, recorded_at: '2026-03-02T00:00:00Z' })),
    });
    expect(await outcome(id)).toMatchObject({ level: 'error', error_code: 'NOT_FOUND' });
    expect(await storedUsage(1)).toEqual(['2.0000000000']);
  });

  it.each([
    ['without a tenant', { contract_id: 'x', readings: readings('1') }, 'TENANT_REQUIRED'],
    ['with an invalid tenant', { tenant_id: 'x', contract_id: 'x', readings: readings('1') }, 'TENANT_REQUIRED'],
    ['with a number as usage', {
      tenant_id: randomUUID(),
      contract_id: 'x',
      readings: [{ ...readings('1')[0], usage_kwh: 1 }],
    }, 'INVALID_JOB'],
  ])('rejects a queued job %s', async (_, payload, error_code) => {
    // Sent directly, to bypass the check in enqueueReadingImport.
    const id = await boss.send(READING_QUEUE, payload);
    expect(await outcome(id)).toMatchObject({ level: 'error', error_code });
  });

  it('refuses to queue a malformed job', async () => {
    await expect(enqueuePriceImport(boss, { first_day: DAY, last_day: '2026-04-10' })).rejects.toMatchObject({
      code: 'INVALID_JOB',
    });
  });
});
