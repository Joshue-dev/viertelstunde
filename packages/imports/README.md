# Import jobs

pg-boss jobs that fill the database. Each can be repeated safely. Failed jobs are retried up to three times.

| Queue | Payload | Notes |
| --- | --- | --- |
| `import-market-prices` | `first_day`, `last_day` (at most 31 days) | Public data, so no tenant |
| `import-meter-readings` | `tenant_id`, `contract_id`, `readings` (at most 3,000) | Rejected without a tenant, or if the contract belongs to another one |

## Market prices

Prices for DE-LU come from the [Energy-Charts API](https://api.energy-charts.info/). If that API does not answer, they come from the chart data on [SMARD.de](https://www.smard.de/), the original publisher. Show the credit "Bundesnetzagentur | SMARD.de" wherever they appear.

- An import is accepted only if every quarter-hour has a price. Gaps are never filled, and hourly prices are never spread across quarter-hours.
- Energy-Charts must also state EUR/MWh and name the source in its licence. SMARD states neither, so the adapter relies on its fixed series number, 4169. No official documentation was found for that format.
- A wrong or incomplete answer from Energy-Charts fails the job. Only an outage triggers the fallback, and one import never mixes both sources.
- Prices are read as text from the JSON, so they never become JavaScript numbers.
- A stored price is never overwritten. A different price for the same interval fails the job with `PRICE_CONFLICT`.
- The Energy-Charts test responses follow the documented format and use invented prices. The SMARD test uses one recorded week.

## Worker

`pnpm --filter @viertelstunde/imports worker` runs both queues after a build. It needs `DATABASE_URL`, `PRICE_IMPORT_DATABASE_URL` and `JOBS_DATABASE_URL`; see [.env.example](../../.env.example). Nothing is scheduled yet: jobs run when they are queued.
