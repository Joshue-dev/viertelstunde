# Viertelstunde

Viertelstunde (working title) explains a dynamic electricity bill and shows which quarter-hours it cannot prove.

**Status:** the calculation engine, the database, the import jobs and the read-only API are built. There is no demo data yet, and `apps/web` is an empty placeholder.

| Folder | Contents |
| --- | --- |
| [packages/engine](packages/engine/README.md) | Calculation rules |
| [packages/db](packages/db/README.md) | Schema, migrations and the tenant-scoped data layer |
| [packages/imports](packages/imports/README.md) | Market-price and meter-reading jobs |
| [apps/api](apps/api/README.md) | Read-only API |

## Disclosures

- Meter readings are synthetic.
- Only selected grid operators are covered.
- Tax rules are simplified.
- No supplier has validated the results.
- Viertelstunde is independent and not affiliated with any company named.

## Development

Requires Node.js 24 or later, pnpm 12 and Docker. The database tests start their own PostgreSQL container.

```bash
pnpm install
pnpm check   # types, lint, tests and build
```

Market prices: Bundesnetzagentur | SMARD.de, through the Energy-Charts API.

Project rules are in [CLAUDE.md](CLAUDE.md).
