import type { BillingPeriod, MarketPrice } from '@viertelstunde/engine';
import { fetchEnergyChartsPrices } from './energy-charts.js';
import { ImportError } from './errors.js';
import type { Fetch } from './price-source.js';
import { fetchSmardPrices } from './smard.js';

export type PriceSource = 'energy-charts' | 'smard';

/**
 * Asks Energy-Charts first, and SMARD only if Energy-Charts does not answer. A wrong or
 * incomplete answer is an error, not a reason to look for a better one. One import never
 * mixes the two sources.
 */
export async function fetchDayAheadPrices(
  period: BillingPeriod,
  fetchImpl: Fetch = fetch,
): Promise<{ source: PriceSource; prices: MarketPrice[] }> {
  try {
    return { source: 'energy-charts', prices: await fetchEnergyChartsPrices(period, fetchImpl) };
  } catch (error) {
    if (!(error instanceof ImportError) || error.code !== 'PRICE_SOURCE_UNAVAILABLE') {
      throw error;
    }
    return { source: 'smard', prices: await fetchSmardPrices(period, fetchImpl) };
  }
}
