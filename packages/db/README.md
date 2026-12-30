# Database

PostgreSQL schema, migrations and the only way to read or write tenant data.

```ts
const store = database.forTenant(tenantId); // fails without a tenant
const input = await store.loadStatementInput({ contract_id, period, as_of, invoice_id });
const result = computeStatement(input);
if (result.ok) await store.saveStatement(contract_id, result.value);
```

## Tenant isolation

1. `TenantStore` filters every query on `tenant_id`. The unscoped Prisma client is never exported.
2. Row-level security repeats the check in PostgreSQL. It is a second layer, and still to be confirmed before production use.
3. Foreign keys include `tenant_id`, so a record cannot refer to another tenant's record.

The open demo routes look up their tenant with `resolveDemoTenant(slug)`. It finds only tenants marked `is_demo`.

A record of another tenant is reported as `NOT_FOUND`. The isolation tests also run as a superuser that bypasses row-level security, so they test the first layer by itself.

## Records that never change

Readings, prices, invoices, tariff versions, statements, statement lines and explanations are insert-only. The app has no update or delete privilege, and triggers stop the table owner too. Lines can only be added in the transaction that creates their statement.

- **Readings:** a correction is a new row with a later `recorded_at`. Repeats are ignored. A different value with the same `recorded_at` is a `READING_CONFLICT`.
- **Tariff versions:** an open version ends the day before the next one starts.
- **Statements:** each save is the next version for its contract and period. The same `input_hash` returns the version that already exists. Intervals are not stored.

## Database logins

| Variable | Role | Access |
| --- | --- | --- |
| `MIGRATION_DATABASE_URL` | Table owner | Migrations only |
| `DATABASE_URL` | Member of `viertelstunde_app` | Reads and inserts, within one tenant |
| `PRICE_IMPORT_DATABASE_URL` | Member of `viertelstunde_price_import` | `market_price` only |

The first migration creates both roles without a login. Create the login users yourself, then run `pnpm --filter @viertelstunde/db migrate`.
