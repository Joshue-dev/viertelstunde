import type { BillingPeriod, MarketPrice } from '@viertelstunde/engine';
import {
  type Fetch,
  fetchText,
  invalid,
  parseObject,
  PRICE_SOURCE_CREDIT,
  PRICE_ZONE,
  PriceTable,
} from './price-source.js';

const PRICE_URL = 'https://api.energy-charts.info/price';

/** Translates one response. Accepts it only if every quarter-hour has a price. */
export function parsePriceResponse(text: string, period: BillingPeriod): MarketPrice[] {
  const { unix_seconds, price, unit, license_info } = parseObject(text);
  if (!Array.isArray(unix_seconds) || !Array.isArray(price) || unix_seconds.length !== price.length) {
    throw invalid('Times and prices do not match.');
  }
  if (typeof unit !== 'string' || unit.replaceAll(' ', '') !== 'EUR/MWh') {
    throw invalid('Prices are not in EUR/MWh.');
  }
  if (typeof license_info !== 'string' || !license_info.includes(PRICE_SOURCE_CREDIT)) {
    throw invalid(`The licence does not name ${PRICE_SOURCE_CREDIT}.`);
  }
  const table = new PriceTable();
  unix_seconds.forEach((seconds: unknown, index) => {
    if (typeof seconds !== 'string' || !/^\d{1,11}$/.test(seconds)) {
      throw invalid('A time is not a whole number of seconds.');
    }
    table.add(Number(seconds) * 1000, price[index]);
  });
  return table.select(period);
}

export async function fetchEnergyChartsPrices(
  period: BillingPeriod,
  fetchImpl: Fetch,
): Promise<MarketPrice[]> {
  const query = new URLSearchParams({
    bzn: PRICE_ZONE,
    start: period.first_day,
    end: period.last_day,
  });
  return parsePriceResponse(await fetchText(`${PRICE_URL}?${query.toString()}`, fetchImpl), period);
}
