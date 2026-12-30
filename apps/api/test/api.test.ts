import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Database, MarketPriceStore } from '@viertelstunde/db';
import { billingDayIntervals, computeStatement, type MeterReading } from '@viertelstunde/engine';
import { Ajv } from 'ajv';
import addFormats from 'ajv-formats';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createApp } from '../src/app.js';
import { DISCLOSURES, MARKET_PRICE_CREDIT } from '../src/config.js';
import * as schemas from '../src/openapi-schemas.js';

const ZONE = 'TEST-API';
const AS_OF = '2026-06-01T00:00:00Z';
const FIRST = '2026-02-10';
const SECOND = '2026-02-11';
const THIRD = '2026-02-12';

interface Seeded {
  slug: string;
  tenant_id: string;
  contract_id: string;
  schedule_id: string;
  /** One statement per day, in order. */
  statements: [string, string, string];
}

let app: NestFastifyApplication;
let database: Database;
let admin: Client;
let demoA: Seeded;
let demoB: Seeded;
let privateTenant: Seeded;

const ajv = new Ajv({ strict: false });
addFormats.default(ajv);

function readings(day: string, usage_kwh: string): MeterReading[] {
  return billingDayIntervals(day).map((interval_start, index) => ({
    interval_start,
    usage_kwh,
    status: index === 0 ? 'preliminary' : 'final',
    recorded_at: '2026-03-01T00:00:00Z',
    is_synthetic: true,
  }));
}

async function seed(isDemo: boolean, usage: string): Promise<Seeded> {
  const tenant_id = randomUUID();
  const slug = `demo-${tenant_id}`;
  await admin.query('INSERT INTO tenant (id, slug, name, is_demo) VALUES ($1, $2, $3, $4)', [
    tenant_id,
    slug,
    'Test',
    isDemo,
  ]);
  const store = database.forTenant(tenant_id);
  const contract_id = await store.createContract({
    reference: 'C-1',
    price_zone: ZONE,
    is_synthetic: true,
  });
  const schedule_id = await store.createTariffSchedule('grid_operator', 'Grid');
  await store.addTariffVersion(schedule_id, {
    valid_from: '2026-01-01',
    valid_to: null,
    source_url: 'https://example.org/sheet',
    is_synthetic: true,
    components: [{ code: 'grid_energy', category: 'fee', basis: 'usage', ct_per_kwh: '10' }],
  });
  await store.assignTariffSchedule(contract_id, schedule_id);
  // The second day has one missing reading; the third has zero usage.
  await store.importReadings(contract_id, readings(FIRST, usage));
  await store.importReadings(contract_id, readings(SECOND, usage).slice(1));
  await store.importReadings(contract_id, readings(THIRD, '0'));

  const save = async (day: string) => {
    const result = computeStatement(
      await store.loadStatementInput({
        contract_id,
        period: { first_day: day, last_day: day },
        as_of: AS_OF,
        invoice_id: null,
      }),
    );
    if (!result.ok) throw new Error(result.error.code);
    return (await store.saveStatement(contract_id, result.value)).statement_id;
  };
  const statements: Seeded['statements'] = [await save(FIRST), await save(SECOND), await save(THIRD)];
  return { slug, tenant_id, contract_id, schedule_id, statements };
}

beforeAll(async () => {
  const urls = inject('urls');
  admin = new Client({ connectionString: urls.admin });
  await admin.connect();
  database = new Database(urls.app);
  const prices = new MarketPriceStore(urls.price_import);
  for (const [day, eur_per_mwh] of [[FIRST, '100'], [SECOND, '120'], [THIRD, '90']] as const) {
    await prices.importPrices(
      ZONE,
      'Test',
      billingDayIntervals(day).map((interval_start) => ({
        interval_start,
        eur_per_mwh,
        is_synthetic: false,
      })),
    );
  }
  await prices.close();
  demoA = await seed(true, '1');
  demoB = await seed(true, '2');
  privateTenant = await seed(false, '3');
  app = await createApp(database);
});

afterAll(async () => {
  await app.close();
  await Promise.all([database.close(), admin.end()]);
});

async function get(url: string, headers: Record<string, string> = {}) {
  const response = await app.inject({ method: 'GET', url, headers });
  return { status: response.statusCode, body: response.json<Record<string, unknown>>(), text: response.body };
}

function expectSchema(schema: schemas.SchemaObject, body: unknown): void {
  const validate = ajv.compile(schema);
  validate(body);
  expect(validate.errors).toBeNull();
}

const changeUrl = (demo: Seeded, later: number, earlier: number) =>
  `/v1/demos/${demo.slug}/statements/${demo.statements[later] ?? ''}/change` +
  `?earlier_statement_id=${demo.statements[earlier] ?? ''}`;

describe('responses', () => {
  it('match the published OpenAPI schemas and carry the disclosures', async () => {
    const base = `/v1/demos/${demoA.slug}`;
    const [, partial] = demoA.statements;
    const cases: [string, schemas.SchemaObject][] = [
      [`${base}/contracts`, schemas.contractListSchema],
      [`${base}/contracts/${demoA.contract_id}/statements`, schemas.statementListSchema],
      [`${base}/statements/${partial}`, schemas.statementSchema],
      [`${base}/statements/${partial}/intervals`, schemas.intervalListSchema],
      [changeUrl(demoA, 1, 0), schemas.changeSchema],
      [changeUrl(demoA, 2, 0), schemas.changeSchema],
    ];
    for (const [url, schema] of cases) {
      const { status, body } = await get(url);
      expect(status, url).toBe(200);
      expectSchema(schemas.withNotices(schema), body);
      expect(body).toMatchObject({
        disclosures: [...DISCLOSURES],
        market_price_credit: MARKET_PRICE_CREDIT,
      });
    }
    const meta = await get('/v1/meta');
    expectSchema(schemas.metaSchema, meta.body);
  });

  it('carry evidence status, gaps and the synthetic label', async () => {
    const [, partial] = demoA.statements;
    const statement = await get(`/v1/demos/${demoA.slug}/statements/${partial}`);
    expect(statement.body['data']).toMatchObject({
      is_complete: false,
      evidence_status: 'missing',
      is_synthetic: true,
      usage_kwh: '95',
      evidence: { missing: { interval_count: 1, usage_kwh: null } },
    });
    const intervals = await get(`/v1/demos/${demoA.slug}/statements/${partial}/intervals`);
    const rows = intervals.body['data'] as unknown[];
    expect(rows).toHaveLength(96);
    expect(rows[0]).toMatchObject({ evidence_status: 'missing', usage_kwh: null });
    expect(rows[1]).toMatchObject({ evidence_status: 'final', usage_kwh: '1', eur_per_mwh: '120' });
  });

  it('explain a change with engine figures only', async () => {
    // Day 1: 96 kWh at 0.10 plus fees 9.60. Day 2: 95 known kWh at 0.12 plus fees 9.50.
    const { body } = await get(changeUrl(demoA, 1, 0));
    expect(body['data']).toMatchObject({
      explanation: {
        origin: 'template',
        sentences: [
          'Bill for 2026-02-11, compared with 2026-02-10: +1.70 EUR.',
          'Usage: -0.10 EUR.',
          'Market price: +1.90 EUR.',
          'Timing: 0.00 EUR.',
          'Fees: -0.10 EUR.',
          'Taxes: 0.00 EUR.',
          'Some readings are missing. The amounts cover only the known part and are incomplete.',
          'This result uses synthetic data.',
          expect.stringContaining('by convention') as string,
        ],
      },
    });
  });

  it('say so when a change cannot be split', async () => {
    const { body } = await get(changeUrl(demoA, 2, 0));
    expect(body['data']).toMatchObject({
      attribution: { status: 'not_attributable', reason: 'ZERO_USAGE' },
      explanation: {
        sentences: expect.arrayContaining([
          'The energy change cannot be split, because usage was zero in the later period.',
          'Some readings are preliminary and may still change.',
        ]) as string[],
      },
    });
  });

  it('publish an OpenAPI document with only read operations', async () => {
    const { body } = await get('/openapi.json');
    const paths = body['paths'] as Record<string, Record<string, unknown>>;
    expect(Object.keys(paths)).toContain('/v1/demos/{demo}/statements/{statement_id}/change');
    expect([...new Set(Object.values(paths).flatMap((path) => Object.keys(path)))]).toEqual(['get']);
  });
});

describe('tenant isolation', () => {
  it('returns 404, not 403, for every record of another tenant', async () => {
    const own = `/v1/demos/${demoA.slug}`;
    const [foreign] = demoB.statements;
    const urls = [
      `${own}/contracts/${demoB.contract_id}/statements`,
      `${own}/statements/${foreign}`,
      `${own}/statements/${foreign}/intervals`,
      `${own}/statements/${foreign}/change?earlier_statement_id=${demoA.statements[0]}`,
      `${own}/statements/${demoA.statements[1]}/change?earlier_statement_id=${foreign}`,
    ];
    for (const url of urls) {
      const { status, body, text } = await get(url);
      expect(status, url).toBe(404);
      expectSchema(schemas.errorSchema, body);
      expect(text).not.toContain(demoB.tenant_id);
    }
  });

  it('lists only the contracts of the demo in the address', async () => {
    for (const demo of [demoA, demoB]) {
      const { body } = await get(`/v1/demos/${demo.slug}/contracts`);
      expect(body['data']).toMatchObject([{ contract_id: demo.contract_id }]);
      expect(body['data']).toHaveLength(1);
    }
  });

  it('ignores a tenant sent by the client', async () => {
    const { body } = await get(`/v1/demos/${demoA.slug}/contracts?tenant_id=${demoB.tenant_id}`, {
      'x-tenant-id': demoB.tenant_id,
    });
    expect(body['data']).toMatchObject([{ contract_id: demoA.contract_id }]);
  });

  it('does not open a tenant that is not a demo', async () => {
    for (const demo of [privateTenant.slug, privateTenant.tenant_id, 'unknown', '%27%20OR%20true']) {
      expect((await get(`/v1/demos/${demo}/contracts`)).status).toBe(404);
    }
  });
});

describe('errors', () => {
  it.each([
    ['an unknown address', () => '/v1/unknown', 404, 'NOT_FOUND'],
    ['an ID that is not a UUID', () => `/v1/demos/${demoA.slug}/statements/1`, 404, 'NOT_FOUND'],
    ['periods in the wrong order', () => changeUrl(demoA, 0, 1), 400, 'INVALID_INPUT'],
    [
      'a missing earlier statement',
      () => `/v1/demos/${demoA.slug}/statements/${demoA.statements[0]}/change`,
      404,
      'NOT_FOUND',
    ],
  ])('have a stable code for %s', async (_, url, status, code) => {
    const response = await get(url());
    expect(response.status).toBe(status);
    expectSchema(schemas.errorSchema, response.body);
    expect(response.body).toMatchObject({ error: { code } });
  });

  it('refuses writes', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'] as const) {
      const response = await app.inject({ method, url: `/v1/demos/${demoA.slug}/contracts` });
      expect(response.statusCode).toBe(404);
    }
  });

  it('withholds intervals that no longer match the statement', async () => {
    const demo = await seed(true, '1');
    await database.forTenant(demo.tenant_id).addTariffVersion(demo.schedule_id, {
      valid_from: FIRST,
      valid_to: null,
      source_url: 'https://example.org/later-sheet',
      is_synthetic: true,
      components: [],
    });
    const { status, body } = await get(`/v1/demos/${demo.slug}/statements/${demo.statements[0]}/intervals`);
    expect(status).toBe(409);
    expect(body).toMatchObject({ error: { code: 'STATEMENT_NOT_REPRODUCIBLE' } });
  });

  it('hides the cause of an unexpected failure', async () => {
    const broken = new Database('postgresql://nobody:secret@127.0.0.1:1/none');
    const brokenApp = await createApp(broken);
    brokenApp.useLogger(false);
    const response = await brokenApp.inject({ method: 'GET', url: '/v1/demos/x/contracts' });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Something went wrong. Please try again later.',
        request_id: expect.any(String) as string,
      },
    });
    await brokenApp.close();
    await broken.close();
  });
});
