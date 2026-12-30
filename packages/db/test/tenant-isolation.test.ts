import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { Database, MarketPriceStore, type TenantStore } from '../src/index.js';
import {
  AS_OF,
  compute,
  connect,
  createTenant,
  pricesFor,
  readingsFor,
  seedContract,
} from './helpers.js';

const ZONE = 'TEST-ISOLATION';
const DAY = '2026-02-11';
const period = { first_day: DAY, last_day: DAY };

/*
 * Runs once as the app, and once as a superuser that bypasses row-level security. The
 * second run proves that the data layer isolates tenants by itself, raw SQL included.
 */
describe.each(['app', 'admin'] as const)('tenant isolation as %s', (role) => {
  let admin: Client;
  let database: Database;
  let storeA: TenantStore;
  let storeB: TenantStore;
  let a: Awaited<ReturnType<typeof seedContract>>;
  let b: Awaited<ReturnType<typeof seedContract>>;

  beforeAll(async () => {
    admin = await connect('admin');
    database = new Database(inject('urls')[role]);
    const prices = new MarketPriceStore(inject('urls').price_import);
    await prices.importPrices(ZONE, 'Test', pricesFor(DAY, '100'));
    await prices.close();
    storeA = database.forTenant(await createTenant(admin));
    storeB = database.forTenant(await createTenant(admin));
    a = await seedContract(storeA, DAY, '1', ZONE);
    b = await seedContract(storeB, DAY, '2', ZONE);
  });

  afterAll(async () => {
    await Promise.all([admin.end(), database.close()]);
  });

  const request = (ids: typeof a) => ({
    contract_id: ids.contract_id,
    period,
    as_of: AS_OF,
    invoice_id: ids.invoice_id,
  });
  const notFound = { code: 'NOT_FOUND' };

  it.each([undefined, null, '', 'tenant-a', "' OR true --"])('fails without a valid tenant: %s', (id) => {
    expect(() => database.forTenant(id)).toThrow(
      expect.objectContaining({ code: 'TENANT_REQUIRED' }),
    );
  });

  it('loads only its own readings, tariffs and invoice', async () => {
    const [inputA, inputB] = await Promise.all([
      storeA.loadStatementInput(request(a)),
      storeB.loadStatementInput(request(b)),
    ]);
    expect(compute(inputA).usage_kwh).toBe('96');
    expect(compute(inputB).usage_kwh).toBe('192');
    expect(inputA.tariff_schedules.map(({ schedule_id }) => schedule_id)).toEqual([a.schedule_id]);
    expect(inputB.tariff_schedules.map(({ schedule_id }) => schedule_id)).toEqual([b.schedule_id]);
  });

  it('keeps tenants apart when many requests share the pool', async () => {
    const results = await Promise.all(
      Array.from({ length: 30 }, async (_, index) => {
        const isA = index % 2 === 0;
        const input = await (isA ? storeA : storeB).loadStatementInput(request(isA ? a : b));
        return [isA, compute(input).usage_kwh];
      }),
    );
    for (const [isA, usage] of results) expect(usage).toBe(isA === true ? '96' : '192');
  });

  it('reports another tenant’s records as not found, for reads and writes', async () => {
    const statementB = compute(await storeB.loadStatementInput(request(b)));
    const savedB = await storeB.saveStatement(b.contract_id, statementB);
    const version = {
      valid_from: '2027-01-01',
      valid_to: null,
      source_url: 'https://example.org',
      is_synthetic: true,
      components: [],
    };
    const invoice = { invoice_number: 'X', ...period, total_eur: '1', is_synthetic: true };
    const attempts = [
      storeA.getStatement(savedB.statement_id),
      storeA.listStatements(b.contract_id),
      storeA.loadStatementInput(request(b)),
      storeA.loadStatementInput({ ...request(a), invoice_id: b.invoice_id }),
      storeA.importReadings(b.contract_id, readingsFor(DAY, '7', '2026-05-02T00:00:00Z')),
      storeA.addInvoice(b.contract_id, invoice),
      storeA.addTariffVersion(b.schedule_id, version),
      storeA.assignTariffSchedule(a.contract_id, b.schedule_id),
      storeA.assignTariffSchedule(b.contract_id, a.schedule_id),
      storeA.saveStatement(b.contract_id, statementB),
      storeA.saveStatement(a.contract_id, statementB),
    ];
    for (const result of await Promise.allSettled(attempts)) {
      expect(result).toMatchObject({ status: 'rejected', reason: notFound });
    }
    // Nothing of tenant B changed.
    expect(compute(await storeB.loadStatementInput(request(b)))).toEqual(statementB);
    expect(await storeB.listStatements(b.contract_id)).toEqual([savedB]);
  });

  it('does not compare a repeated reading with another tenant’s', async () => {
    // Same interval and recorded_at as tenant B, but a different value.
    expect(await storeA.importReadings(a.contract_id, readingsFor(DAY, '1'))).toEqual({
      inserted_count: 0,
    });
  });
});
