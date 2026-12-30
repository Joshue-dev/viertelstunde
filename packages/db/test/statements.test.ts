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
  withoutIntervals,
} from './helpers.js';

const ZONE = 'TEST-STATEMENTS';
const DAY = '2026-03-29';
const period = { first_day: DAY, last_day: DAY };

let admin: Client;
let database: Database;
let prices: MarketPriceStore;
let store: TenantStore;
let ids: Awaited<ReturnType<typeof seedContract>>;

beforeAll(async () => {
  admin = await connect('admin');
  database = new Database(inject('urls').app);
  prices = new MarketPriceStore(inject('urls').price_import);
  await prices.importPrices(ZONE, 'Test', pricesFor(DAY, '-12.345'));
});

afterAll(async () => {
  await Promise.all([admin.end(), database.close(), prices.close()]);
});

async function freshContract() {
  store = database.forTenant(await createTenant(admin));
  ids = await seedContract(store, DAY, '0.123', ZONE);
}

const request = (as_of = AS_OF) => ({
  contract_id: ids.contract_id,
  period,
  as_of,
  invoice_id: ids.invoice_id,
});

describe('statements', () => {
  beforeAll(freshContract);

  it('stores and returns exactly what the engine computed', async () => {
    const input = await store.loadStatementInput(request());
    expect(input.readings).toHaveLength(92);
    const computed = compute(input);
    const { statement_id, contract_id, version, created_at, ...stored } = await store.saveStatement(
      ids.contract_id,
      computed,
    );
    expect(stored).toEqual(withoutIntervals(computed));
    expect({ contract_id, version }).toEqual({ contract_id: ids.contract_id, version: 1 });
    expect(created_at).toMatch(/Z$/);
    expect(await store.getStatement(statement_id)).toMatchObject(stored);
    // Divisions leave 24 decimals, and VAT on them more. None may be cut off.
    expect(stored.total.amount_eur?.split('.')[1]?.length).toBeGreaterThan(20);
  });

  it('stores unknown amounts as unknown', async () => {
    const input = await store.loadStatementInput(request('2026-01-01T00:00:00Z'));
    expect(input.readings).toEqual([]);
    const { usage_kwh, energy } = await store.saveStatement(ids.contract_id, compute(input));
    expect({ usage_kwh, energy }).toEqual({
      usage_kwh: null,
      energy: { amount_eur: null, display_eur: null },
    });
  });
});

describe('statement versions', () => {
  beforeAll(freshContract);

  it('creates a new version for a late reading and leaves the old one unchanged', async () => {
    const first = await store.saveStatement(
      ids.contract_id,
      compute(await store.loadStatementInput(request())),
    );
    const late = readingsFor(DAY, '5', '2026-06-15T00:00:00Z').slice(0, 1);
    await store.importReadings(ids.contract_id, late);

    const second = await store.saveStatement(
      ids.contract_id,
      compute(await store.loadStatementInput(request('2026-07-01T00:00:00Z'))),
    );
    expect(second.version).toBe(2);
    expect(second.usage_kwh).not.toBe(first.usage_kwh);
    expect(await store.getStatement(first.statement_id)).toEqual(first);

    // Replaying the old as_of finds version 1 again instead of adding a third.
    const replay = await store.saveStatement(
      ids.contract_id,
      compute(await store.loadStatementInput(request())),
    );
    expect(replay).toEqual(first);
    expect((await store.listStatements(ids.contract_id)).map(({ version }) => version)).toEqual([1, 2]);
  });

  it('numbers concurrent saves without gaps or repeats', async () => {
    await freshContract();
    const statements = await Promise.all(
      ['01', '02', '02', '03', '04'].map(async (day) =>
        compute(await store.loadStatementInput(request(`2026-08-${day}T00:00:00Z`))),
      ),
    );
    const saved = await Promise.all(
      statements.map((statement) => store.saveStatement(ids.contract_id, statement)),
    );
    expect(new Set(saved.map(({ version }) => version))).toEqual(new Set([1, 2, 3, 4]));
  });
});

describe('readings', () => {
  beforeAll(freshContract);
  const load = async (as_of: string) => (await store.loadStatementInput(request(as_of))).readings[0]?.usage_kwh;

  it('is safe to repeat and accepts corrections out of order', async () => {
    const newer = readingsFor(DAY, '3', '2026-05-20T00:00:00Z').slice(0, 1);
    const older = readingsFor(DAY, '2', '2026-05-10T00:00:00Z').slice(0, 1);
    expect(await store.importReadings(ids.contract_id, newer)).toEqual({ inserted_count: 1 });
    expect(await store.importReadings(ids.contract_id, older)).toEqual({ inserted_count: 1 });
    expect(await store.importReadings(ids.contract_id, [...older, ...newer])).toEqual({
      inserted_count: 0,
    });
    expect(await load('2026-05-15T00:00:00Z')).toBe('2.0000000000');
    expect(await load('2026-05-20T00:00:00Z')).toBe('3.0000000000');
  });

  it('rejects a conflicting repeat and stores nothing from that batch', async () => {
    const [stored] = readingsFor(DAY, '9');
    const [added] = readingsFor(DAY, '9', '2026-05-30T00:00:00Z');
    if (stored === undefined || added === undefined) throw new Error('Empty fixture.');
    await expect(store.importReadings(ids.contract_id, [added, stored])).rejects.toMatchObject({
      code: 'READING_CONFLICT',
    });
    expect(await load('2026-05-31T00:00:00Z')).toBe('3.0000000000');
  });
});

describe('tariffs', () => {
  beforeAll(freshContract);

  it('ends an open version the day before the next one starts', async () => {
    await store.addTariffVersion(ids.schedule_id, {
      valid_from: '2026-03-29',
      valid_to: null,
      source_url: 'https://example.org/new',
      is_synthetic: true,
      components: [{ code: 'grid_energy', category: 'fee', basis: 'usage', ct_per_kwh: '20' }],
    });
    const { tariff_schedules } = await store.loadStatementInput(request());
    expect(tariff_schedules[0]?.versions.map((v) => [v.valid_from, v.valid_to])).toEqual([
      ['2026-01-01', '2026-03-28'],
      ['2026-03-29', null],
    ]);
  });

  it('never replaces a version', async () => {
    const repeat = store.addTariffVersion(ids.schedule_id, {
      valid_from: '2026-01-01',
      valid_to: null,
      source_url: 'https://example.org/changed',
      is_synthetic: true,
      components: [],
    });
    await expect(repeat).rejects.toMatchObject({ code: 'ALREADY_EXISTS' });
  });
});

describe('market prices', () => {
  it('ignores repeats and rejects a changed price', async () => {
    const same = await prices.importPrices(ZONE, 'Test', pricesFor(DAY, '-12.3450'));
    expect(same).toEqual({ inserted_count: 0 });
    await expect(
      prices.importPrices(ZONE, 'Test', pricesFor(DAY, '1').slice(0, 1)),
    ).rejects.toMatchObject({ code: 'PRICE_CONFLICT' });
  });
});
