import { Database, MarketPriceStore, type StoredStatement, TenantAdmin } from '@viertelstunde/db';
import { attributeChange } from '@viertelstunde/engine';
import { periodIntervals } from '@viertelstunde/imports';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { SCENARIOS, type Scenario } from '../src/scenarios.js';
import { seedScenario } from '../src/seed.js';
import { BERLIN_GRID, LEVIES_AND_TAXES, MUNICH_GRID } from '../src/tariffs.js';

const ZONE = 'TEST-DEMO';
const PRICES = ['40.10', '-5.25', '180.00', '95.50', '62.33'];

let admin: TenantAdmin;
let database: Database;

function scenario(slug: string): Scenario {
  const found = SCENARIOS.find((item) => item.slug === slug);
  if (found === undefined) throw new Error('Unknown scenario.');
  return found;
}

async function statements(slug: string): Promise<[StoredStatement, StoredStatement]> {
  const store = database.forTenant(await database.resolveDemoTenant(slug));
  const [contract] = await store.listContracts();
  const [september, october, ...rest] = await store.listStatements(contract?.contract_id ?? '');
  if (september === undefined || october === undefined) throw new Error('Missing statement.');
  expect(rest).toEqual([]);
  return [september, october];
}

beforeAll(() => {
  admin = new TenantAdmin(inject('urls').admin);
  database = new Database(inject('urls').app);
});

afterAll(async () => {
  await Promise.all([admin.close(), database.close()]);
});

describe('demo seed', () => {
  it('publishes nothing when market prices are missing', async () => {
    await expect(seedScenario(admin, database, scenario('berlin'), ZONE)).rejects.toThrow(
      'MARKET_PRICE_MISSING',
    );
    expect(await database.resolveDemoTenant('berlin')).toBeNull();
  });

  it('creates each demo once', async () => {
    const prices = new MarketPriceStore(inject('urls').price_import);
    const starts = periodIntervals({ first_day: '2026-09-01', last_day: '2026-10-31' });
    await prices.importPrices(
      ZONE,
      'Test',
      starts.map((interval_start, index) => ({
        interval_start,
        eur_per_mwh: PRICES[index % PRICES.length] ?? '0',
        is_synthetic: true,
      })),
    );
    expect(await prices.countPrices(ZONE, starts)).toBe(2880 + 2980);
    await prices.close();
    for (const item of SCENARIOS) {
      expect(await seedScenario(admin, database, item, ZONE)).toBe('created');
      expect(await seedScenario(admin, database, item, ZONE)).toBe('exists');
    }
  });

  it('gives Berlin complete bills that reconcile', async () => {
    const [september, october] = await statements('berlin');
    for (const [statement, count] of [[september, 2880], [october, 2980]] as const) {
      expect(statement).toMatchObject({
        is_complete: true,
        evidence_status: 'final',
        is_synthetic: true,
        evidence: { final: { interval_count: count } },
        reconciliation: { status: 'reconciled', difference: { display_eur: '0.00' } },
      });
    }
    expect(attributeChange(september, october)).toMatchObject({
      ok: true,
      value: { status: 'attributed', is_complete: true },
    });
  });

  it('gives Munich preliminary and missing readings and invoices that do not match', async () => {
    const [september, october] = await statements('munich');
    expect(september).toMatchObject({
      is_complete: true,
      evidence_status: 'preliminary',
      evidence: { preliminary: { interval_count: 192 }, missing: { interval_count: 0 } },
      reconciliation: { status: 'unexplained_difference' },
    });
    expect(september.reconciliation.difference.display_eur).toMatch(/^[1-9]/);
    expect(october).toMatchObject({
      is_complete: false,
      evidence_status: 'missing',
      evidence: { preliminary: { interval_count: 192 }, missing: { interval_count: 20 } },
      reconciliation: { status: 'incomplete' },
    });
  });
});

describe('approved tariffs', () => {
  it('match the table approved on 2026-12-30', () => {
    const rates = (schedules: typeof BERLIN_GRID) =>
      schedules.flatMap(({ version }) =>
        version.components.map((component) => {
          const { code, category, basis, ...rate } = component;
          return [code, category, basis, ...Object.values(rate)].join(' ');
        }),
      );
    expect(rates(BERLIN_GRID)).toEqual([
      'grid_energy fee usage 7.46',
      'grid_base fee year 33.36',
      'concession_fee fee usage 0.11',
      'smart_meter fee year 25.21',
    ]);
    expect(rates(MUNICH_GRID)).toEqual([
      'grid_energy fee usage 6.47',
      'grid_base fee year 63.27',
      'concession_fee fee usage 0.11',
      'smart_meter fee year 25.21',
    ]);
    expect(rates(LEVIES_AND_TAXES)).toEqual([
      'kwkg_levy fee usage 0.446',
      'offshore_levy fee usage 0.941',
      'special_grid_use_surcharge fee usage 1.559',
      'electricity_tax tax usage 2.05',
      'vat tax net_amount 19',
    ]);
  });
});
