import type { BillingPeriod } from '@viertelstunde/engine';
import { periodIntervals } from '../src/energy-charts.js';

/** A response in the documented Energy-Charts format. The prices are invented. */
export function priceResponse(
  period: BillingPeriod,
  price: (index: number) => string = () => '87.35',
  include: (index: number) => boolean = () => true,
): string {
  const rows = periodIntervals(period)
    .map((start, index) => [Date.parse(start) / 1000, price(index)] as const)
    .filter((_, index) => include(index));
  return `{"license_info":"CC BY 4.0 (creativecommons.org/licenses/by/4.0) from Bundesnetzagentur | SMARD.de",
    "unix_seconds":[${rows.map(([seconds]) => seconds).join(',')}],
    "price":[${rows.map(([, value]) => value).join(',')}],
    "unit":"EUR / MWh","deprecated":false}`;
}
