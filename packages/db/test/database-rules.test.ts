import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { Database, MarketPriceStore } from '../src/index.js';
import { runPrisma } from '../src/testing.js';
import { AS_OF, compute, connect, createTenant, pricesFor, seedContract } from './helpers.js';

const ZONE = 'TEST-RULES';
const DAY = '2026-02-10';
const APPEND_ONLY = [
  'meter_reading',
  'market_price',
  'invoice',
  'tariff_version',
  'tariff_component',
  'statement',
  'statement_line',
  'explanation',
];
const TENANT_TABLES = [
  'contract',
  'tariff_schedule',
  'contract_tariff_schedule',
  'tariff_version',
  'tariff_component',
  'meter_reading',
  'invoice',
  'statement',
  'statement_line',
  'explanation',
];

let admin: Client;
let app: Client;
let priceImport: Client;
let database: Database;
let tenantA: string;
let tenantB: string;
let a: Awaited<ReturnType<typeof seedContract>>;
let b: Awaited<ReturnType<typeof seedContract>>;
let statementA: string;

beforeAll(async () => {
  [admin, app, priceImport] = await Promise.all([
    connect('admin'),
    connect('app'),
    connect('price_import'),
  ]);
  database = new Database(inject('urls').app);
  const prices = new MarketPriceStore(inject('urls').price_import);
  await prices.importPrices(ZONE, 'Test', pricesFor(DAY, '100'));
  await prices.close();

  tenantA = await createTenant(admin);
  tenantB = await createTenant(admin);
  a = await seedContract(database.forTenant(tenantA), DAY, '1', ZONE);
  b = await seedContract(database.forTenant(tenantB), DAY, '2', ZONE);
  const save = async (tenant: string, ids: typeof a) => {
    const store = database.forTenant(tenant);
    const input = await store.loadStatementInput({
      contract_id: ids.contract_id,
      period: { first_day: DAY, last_day: DAY },
      as_of: AS_OF,
      invoice_id: ids.invoice_id,
    });
    const { statement_id } = await store.saveStatement(ids.contract_id, compute(input));
    await admin.query(
      `INSERT INTO explanation (id, tenant_id, statement_id, origin, facts, body)
       VALUES (gen_random_uuid(), $1, $2, 'template', '{}', 'Test')`,
      [tenant, statement_id],
    );
    return statement_id;
  };
  statementA = await save(tenantA, a);
  await save(tenantB, b);
});

afterAll(async () => {
  await Promise.all([admin.end(), app.end(), priceImport.end(), database.close()]);
});

async function asTenant(client: Client, tenant: string): Promise<void> {
  await client.query("SELECT set_config('app.tenant_id', $1, false)", [tenant]);
}

describe('migrations', () => {
  it('match schema.prisma', async () => {
    const args = ['migrate', 'diff', '--from-config-datasource', '--to-schema'];
    await runPrisma(inject('urls').admin, [...args, 'prisma/schema.prisma', '--exit-code']);
  });
});

describe('append-only tables', () => {
  // The admin owns the tables and is a superuser, so this proves the triggers.
  it.each(APPEND_ONLY)('%s rejects update, delete and truncate even from the owner', async (table) => {
    for (const sql of [
      `UPDATE ${table} SET created_at = now()`,
      `DELETE FROM ${table}`,
      `TRUNCATE ${table} CASCADE`,
    ]) {
      const statement =
        table === 'tariff_component' || table === 'statement_line'
          ? sql.replace('created_at = now()', "code = 'changed'")
          : sql;
      await expect(admin.query(statement), statement).rejects.toMatchObject({ code: '23001' });
    }
  });

  it('gives the app no update, delete or truncate privilege on any table', async () => {
    const { rows } = await admin.query(
      `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'r'
         AND (has_table_privilege('app_login', c.oid, 'UPDATE, DELETE, TRUNCATE')
           OR has_table_privilege('price_login', c.oid, 'UPDATE, DELETE, TRUNCATE')
           OR pg_get_userbyid(c.relowner) IN ('app_login', 'viertelstunde_app'))`,
    );
    expect(rows).toEqual([]);
  });

  it('rejects a line added to a finished statement', async () => {
    await expect(
      admin.query(
        `INSERT INTO statement_line
         SELECT tenant_id, statement_id, 99, code, category, tariff_version_id, source_url, first_day,
           last_day, quantity, quantity_unit, rate, rate_unit, amount_eur, display_eur, evidence_status
         FROM statement_line WHERE statement_id = $1 LIMIT 1`,
        [statementA],
      ),
    ).rejects.toMatchObject({ code: '23001' });
  });

  it('rejects a component added to an existing tariff version', async () => {
    await expect(
      admin.query(
        `INSERT INTO tariff_component (tenant_id, tariff_version_id, code, category, basis, ct_per_kwh)
         VALUES ($1, $2, 'late', 'fee', 'usage', 1)`,
        [tenantA, a.tariff_version_id],
      ),
    ).rejects.toMatchObject({ code: '23001' });
  });
});

describe('checks', () => {
  it.each([
    ['negative usage', "'2026-02-10T12:00:00Z'", '-1', 'meter_reading_usage_not_negative'],
    ['a time off the quarter-hour', "'2026-02-10T12:07:00Z'", '1', 'meter_reading_quarter_hour'],
  ])('rejects %s', async (_, start, usage, constraint) => {
    await expect(
      admin.query(
        `INSERT INTO meter_reading
           (tenant_id, contract_id, interval_start, recorded_at, usage_kwh, status, is_synthetic)
         VALUES ($1, $2, ${start}, now(), ${usage}, 'final', true)`,
        [tenantA, a.contract_id],
      ),
    ).rejects.toMatchObject({ constraint });
  });
});

describe('row-level security', () => {
  it('covers every table that has a tenant_id', async () => {
    const { rows } = await admin.query<{ name: string }>(
      `SELECT c.relname AS name FROM pg_class c
       JOIN pg_attribute t ON t.attrelid = c.oid AND t.attname = 'tenant_id'
       WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace AND c.relrowsecurity`,
    );
    expect(rows.map(({ name }) => name).sort()).toEqual([...TENANT_TABLES].sort());
    const all = await admin.query(
      `SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND column_name = 'tenant_id'`,
    );
    expect(all.rowCount).toBe(TENANT_TABLES.length);
  });

  it.each(TENANT_TABLES)('%s shows a raw, unfiltered query only the current tenant', async (table) => {
    await asTenant(app, '');
    expect((await app.query(`SELECT 1 FROM ${table}`)).rowCount).toBe(0);
    await asTenant(app, tenantA);
    const { rows } = await app.query<{ tenant_id: string }>(`SELECT DISTINCT tenant_id FROM ${table}`);
    expect(rows).toEqual([{ tenant_id: tenantA }]);
  });

  it('rejects a row written for another tenant', async () => {
    await asTenant(app, tenantA);
    await expect(
      app.query(
        `INSERT INTO contract (id, tenant_id, reference, price_zone, is_synthetic)
         VALUES (gen_random_uuid(), $1, 'X', 'X', true)`,
        [tenantB],
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('rejects a reference to a record of another tenant, even from the owner', async () => {
    await expect(
      admin.query(
        `INSERT INTO invoice (id, tenant_id, contract_id, invoice_number, first_day, last_day,
           total_eur, is_synthetic)
         VALUES (gen_random_uuid(), $1, $2, 'X', '2026-02-10', '2026-02-10', 1, true)`,
        [tenantA, b.contract_id],
      ),
    ).rejects.toMatchObject({ code: '23503' });
  });
});

describe('demo tenants', () => {
  it('resolves a slug only for a demo tenant, and shows the app nothing else', async () => {
    const id = await createTenant(admin);
    expect(await database.resolveDemoTenant(id)).toBeNull();
    await admin.query('UPDATE tenant SET is_demo = true WHERE id = $1', [id]);
    expect(await database.resolveDemoTenant(id)).toBe(id);
    expect(await database.resolveDemoTenant(id.toUpperCase())).toBeNull();
    await asTenant(app, '');
    expect((await app.query('SELECT 1 FROM tenant')).rowCount).toBe(0);
    await expect(
      priceImport.query("SELECT resolve_demo_tenant('x')"),
    ).rejects.toMatchObject({ code: '42501' });
  });
});

describe('market price access', () => {
  it('lets the app read but not write prices', async () => {
    expect((await app.query('SELECT 1 FROM market_price LIMIT 1')).rowCount).toBe(1);
    await expect(
      app.query(`INSERT INTO market_price VALUES ('X', '2026-01-01T00:00:00Z', 1, 'X', false)`),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it.each(['tenant', ...TENANT_TABLES])('keeps the price import out of %s', async (table) => {
    await expect(priceImport.query(`SELECT 1 FROM ${table}`)).rejects.toMatchObject({ code: '42501' });
  });
});
