# Import jobs

pg-boss jobs that fill the database. Each can be repeated safely. Failed jobs are retried up to three times.

| Queue | Payload | Notes |
| --- | --- | --- |
| `import-market-prices` | `first_day`, `last_day` (at most 31 days) | Public data, so no tenant |
| `import-meter-readings` | `tenant_id`, `contract_id`, `readings` (at most 3,000) | Rejected without a tenant, or if the contract belongs to another one |

## Market prices

Prices for DE-LU come from the [Energy-Charts API](https://api.energy-charts.info/). Show the credit "Bundesnetzagentur | SMARD.de" wherever they appear.

- A response is accepted only if every quarter-hour has a price in EUR/MWh and the licence names the source. Gaps are never filled, and hourly prices are never spread across quarter-hours.
- Prices are read as text from the JSON, so they never become JavaScript numbers.
- A stored price is never overwritten. A different price for the same interval fails the job with `PRICE_CONFLICT`.
- The test responses follow the documented format and use invented prices.

## Worker

`pnpm --filter @viertelstunde/imports worker` runs both queues after a build. It needs `DATABASE_URL`, `PRICE_IMPORT_DATABASE_URL` and `JOBS_DATABASE_URL`; see [.env.example](../../.env.example). Nothing is scheduled yet: jobs run when they are queued.
