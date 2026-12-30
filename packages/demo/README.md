# Demo data

`pnpm demo:seed` imports the market prices for September and October 2026, then creates two demo tenants. Running it again changes nothing. If prices are unavailable, it creates no demo; it never invents prices.

| Demo | Readings | Invoices |
| --- | --- | --- |
| `berlin` | Complete and final | Match the recomputed bills |
| `munich` | September: 29 and 30 preliminary. October: 30 and 31 preliminary, 20 quarter-hours missing | Too high, because the synthetic supplier bills the wrong concession fee (2.39 instead of 0.11 ct/kWh) |

**Real:** market prices, and the grid, metering, levy and tax rates in [tariffs.ts](src/tariffs.ts), each with its source link.

**Synthetic, and labelled as such:** households, meter readings, invoices, and the supplier's base price and markup.

The missing hour on 25 October is the repeated hour when the clocks go back.
