import { randomUUID } from 'node:crypto';
import {
  billingDayIntervals,
  computeStatement,
  type MarketPrice,
  type MeterReading,
  type Statement,
  type StatementInput,
  type StatementSummary,
} from '@viertelstunde/engine';
import { Client } from 'pg';
import { inject } from 'vitest';
import type { TenantStore } from '../src/index.js';

export const AS_OF = '2026-06-01T00:00:00.000Z';

export async function connect(role: 'admin' | 'app' | 'price_import'): Promise<Client> {
  const client = new Client({ connectionString: inject('urls')[role] });
  await client.connect();
  return client;
}

export async function createTenant(admin: Client): Promise<string> {
  const id = randomUUID();
  await admin.query('INSERT INTO tenant (id, slug, name) VALUES ($1, $2, $3)', [id, id, 'Test']);
  return id;
}

export function readingsFor(
  day: string,
  usage_kwh: string,
  recorded_at = '2026-05-01T00:00:00.000Z',
): MeterReading[] {
  return billingDayIntervals(day).map((interval_start) => ({
    interval_start,
    usage_kwh,
    status: 'final',
    recorded_at,
    is_synthetic: true,
  }));
}

export function pricesFor(day: string, eur_per_mwh: string): MarketPrice[] {
  return billingDayIntervals(day).map((interval_start) => ({
    interval_start,
    eur_per_mwh,
    is_synthetic: false,
  }));
}

/** The same references, names and numbers for every tenant, so that data overlaps. */
export async function seedContract(store: TenantStore, day: string, usage: string, zone: string) {
  const contract_id = await store.createContract({
    reference: 'C-1',
    price_zone: zone,
    is_synthetic: true,
  });
  const schedule_id = await store.createTariffSchedule('grid_operator', 'Grid');
  const tariff_version_id = await store.addTariffVersion(schedule_id, {
    valid_from: '2026-01-01',
    valid_to: null,
    source_url: 'https://example.org/2026',
    is_synthetic: true,
    components: [
      { code: 'grid_energy', category: 'fee', basis: 'usage', ct_per_kwh: '10.50' },
      { code: 'base_fee', category: 'fee', basis: 'month', eur_per_month: '9.99' },
      { code: 'meter_fee', category: 'fee', basis: 'year', eur_per_year: '20' },
      { code: 'vat', category: 'tax', basis: 'net_amount', percent: '19' },
    ],
  });
  await store.assignTariffSchedule(contract_id, schedule_id);
  const invoice_id = await store.addInvoice(contract_id, {
    invoice_number: 'R-1',
    first_day: day,
    last_day: day,
    total_eur: '12.34',
    is_synthetic: true,
  });
  await store.importReadings(contract_id, readingsFor(day, usage));
  return { contract_id, schedule_id, tariff_version_id, invoice_id };
}

export function compute(input: StatementInput): Statement {
  const result = computeStatement(input);
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

export function withoutIntervals(statement: Statement): StatementSummary {
  return Object.fromEntries(
    Object.entries(statement).filter(([key]) => key !== 'intervals'),
  ) as unknown as StatementSummary;
}
