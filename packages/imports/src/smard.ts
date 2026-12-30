import type { BillingPeriod, MarketPrice } from '@viertelstunde/engine';
import {
  type Fetch,
  fetchText,
  invalid,
  parseObject,
  periodIntervals,
  PRICE_ZONE,
  PriceTable,
} from './price-source.js';

/**
 * The chart data behind SMARD.de. Series 4169 is the day-ahead price for DE-LU in
 * EUR/MWh; the response itself names neither. An index lists the start of each weekly file.
 */
const SERIES = '4169';
const BASE_URL = `https://www.smard.de/app/chart_data/${SERIES}/${PRICE_ZONE}`;

function parseMilliseconds(value: unknown): number {
  if (typeof value !== 'string' || !/^\d{1,14}$/.test(value)) {
    throw invalid('A time is not a whole number of milliseconds.');
  }
  return Number(value);
}

/** The weekly files that overlap the period. */
export function selectWeeks(indexText: string, period: BillingPeriod): number[] {
  const { timestamps } = parseObject(indexText);
  if (!Array.isArray(timestamps)) {
    throw invalid('The index has no list of files.');
  }
  const starts = timestamps.map(parseMilliseconds).sort((a, b) => a - b);
  const intervals = periodIntervals(period).map((start) => Date.parse(start));
  const first = intervals[0] ?? 0;
  const last = intervals.at(-1) ?? 0;
  return starts.filter((start, index) => start <= last && (starts[index + 1] ?? Infinity) > first);
}

export function parseWeeks(texts: readonly string[], period: BillingPeriod): MarketPrice[] {
  const table = new PriceTable();
  for (const text of texts) {
    const { series } = parseObject(text);
    if (!Array.isArray(series)) {
      throw invalid('A weekly file has no prices.');
    }
    for (const row of series as unknown[]) {
      if (!Array.isArray(row) || row.length !== 2) {
        throw invalid('A row is not a pair of time and price.');
      }
      table.add(parseMilliseconds(row[0]), row[1]);
    }
  }
  return table.select(period);
}

export async function fetchSmardPrices(
  period: BillingPeriod,
  fetchImpl: Fetch,
): Promise<MarketPrice[]> {
  const weeks = selectWeeks(await fetchText(`${BASE_URL}/index_quarterhour.json`, fetchImpl), period);
  const texts: string[] = [];
  // One at a time, to go easy on a public service.
  for (const week of weeks) {
    const name = `${SERIES}_${PRICE_ZONE}_quarterhour_${week}.json`;
    texts.push(await fetchText(`${BASE_URL}/${name}`, fetchImpl));
  }
  return parseWeeks(texts, period);
}
