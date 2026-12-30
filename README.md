# Viertelstunde

Viertelstunde (working title) explains a dynamic electricity bill and shows which quarter-hours it cannot prove.

**Status:** the calculation engine, the database, the import jobs and the read-only API are built. `apps/web` is an empty placeholder.

| Folder | Contents |
| --- | --- |
| [packages/engine](packages/engine/README.md) | Calculation rules |
| [packages/db](packages/db/README.md) | Schema, migrations and the tenant-scoped data layer |
| [packages/imports](packages/imports/README.md) | Market-price and meter-reading jobs |
| [packages/demo](packages/demo/README.md) | Demo tariffs, scenarios and seed command |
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

To run the API with demo data, copy `.env.example` to `.env`, then:

```bash
docker compose up -d --wait
pnpm build
pnpm demo:migrate
pnpm demo:seed    # imports real market prices, so it needs internet access
pnpm demo:api     # http://localhost:8080/v1/demos/berlin/contracts
```

Market prices: Bundesnetzagentur | SMARD.de, through the Energy-Charts API or, if that is down, directly from SMARD.de.

Project rules are in [CLAUDE.md](CLAUDE.md).
