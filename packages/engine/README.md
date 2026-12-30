# Calculation engine

A pure TypeScript package. It has no database, network, clock, environment or framework access; a lint rule enforces this. The same inputs always give the same result.

- `computeStatement(input)` recomputes one bill and reconciles it with the invoice.
- `attributeChange(earlier, later)` explains the change between two statements.

Both return `{ ok: true, value }` or `{ ok: false, error }` with a stable error code. Values are decimal strings going in and out, and results are plain JSON.

## Rules

| Topic | Rule |
| --- | --- |
| Billing days | Whole days in `Europe/Berlin`, with 92, 96 or 100 intervals. |
| Energy | Usage × the market price of that interval. A missing price is an error. |
| Tariff schedules | Each price sheet (supplier, grid operator, taxes) has its own versions. Each needs exactly one valid version per day. |
| Usage charges | ct/kWh × known usage. |
| Standing charges | Monthly: rate × days ÷ days in that month. Yearly: rate × days ÷ 365, or 366 in a leap year. |
| Percentage taxes | Applied to the sum of all other lines, including per-kWh taxes, and never to each other. |
| Readings | The latest row recorded at or before `as_of` counts. Exact repeats are ignored. Different rows with the same `recorded_at` are an error. |
| Missing readings | Usage and cost are `null`, never zero. Totals cover the known part and `is_complete` is false. |
| Reconciliation | Invoice − recomputed. Up to €0.01 either way is `reconciled`. With missing readings the status is `incomplete`. |
| Attribution | Usage, then market price, then timing. This order is a convention, and every result carries the disclosure. |
| Average market price | Covers every interval in the period, including those without a reading. |

## Precision and rounding

Sums, differences and products are exact. Only division is inexact, and its result is fixed to 24 decimals. Timing is the remainder of the energy change, and is checked against its own formula with a tolerance of €0.000000001.

Every amount has an exact `amount_eur` and a rounded `display_eur`. Display values round half-up to cents, with halves moving away from zero. If rounded parts do not add up, the leftover cents go to the largest part by absolute value; the first one wins a tie.

The displayed total change is the difference between the two displayed totals, not the rounded exact change. In example C the bills show €6.42 and €9.99, so the change shows €3.57 although it is exactly €3.57714.

## Input hash

`input_hash` covers the engine version and everything that can affect the result. It leaves out readings recorded after `as_of`, superseded readings, and tariff versions not used in the period. Replaying an old `as_of` after a correction therefore gives the same hash.

## Hand-worked examples

The working is written out next to each test.

| Example | Covers | Test |
| --- | --- | --- |
| A | Energy, fees and taxes for one day: €6.41648 | [pricing.test.ts](test/pricing.test.ts) |
| B | Tariff and VAT change between two days | [pricing.test.ts](test/pricing.test.ts) |
| C | Change attribution between two days: €3.57714, shown as €3.57 | [attribution.test.ts](test/attribution.test.ts) |
