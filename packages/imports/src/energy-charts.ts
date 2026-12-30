import { type BillingPeriod, billingDayIntervals, type MarketPrice } from '@viertelstunde/engine';
import { ImportError } from './errors.js';

/** Must be shown wherever these prices appear. */
export const PRICE_SOURCE_CREDIT = 'Bundesnetzagentur | SMARD.de';

/** Credit, licence and completeness are only checked for this zone. */
export const PRICE_ZONE = 'DE-LU';

const PRICE_URL = 'https://api.energy-charts.info/price';
const TIMEOUT_MS = 20_000;
const PRICE_PATTERN = /^-?\d+(\.\d+)?$/;

export type Fetch = (url: string, init: { signal: AbortSignal }) => Promise<Response>;

/**
 * Parses JSON but keeps every number as its original text, so that a price never
 * becomes a JavaScript number.
 */
export function parseJsonKeepingNumbers(text: string): unknown {
  const keepText = (_key: string, value: unknown, context?: { source?: string }): unknown => {
    if (typeof value !== 'number') return value;
    if (context?.source === undefined) {
      throw new Error('This runtime cannot read JSON numbers as text. Use Node.js 24 or later.');
    }
    return context.source;
  };
  return JSON.parse(text, keepText) as unknown;
}

export function periodIntervals({ first_day, last_day }: BillingPeriod): string[] {
  const starts: string[] = [];
  const end = Date.parse(`${last_day}T00:00:00Z`);
  for (let day = Date.parse(`${first_day}T00:00:00Z`); day <= end; day += 24 * 60 * 60 * 1000) {
    starts.push(...billingDayIntervals(new Date(day).toISOString().slice(0, 10)));
  }
  return starts;
}

function invalid(message: string): ImportError {
  return new ImportError('PRICE_SOURCE_INVALID', message);
}

/** Translates one response. Accepts it only if every quarter-hour has a price. */
export function parsePriceResponse(text: string, period: BillingPeriod): MarketPrice[] {
  let body: unknown;
  try {
    body = parseJsonKeepingNumbers(text);
  } catch (cause) {
    throw new ImportError('PRICE_SOURCE_INVALID', 'The price response is not JSON.', { cause });
  }
  if (typeof body !== 'object' || body === null) {
    throw invalid('The price response is not an object.');
  }
  const { unix_seconds, price, unit, license_info } = body as Record<string, unknown>;
  if (!Array.isArray(unix_seconds) || !Array.isArray(price) || unix_seconds.length !== price.length) {
    throw invalid('Times and prices do not match.');
  }
  if (typeof unit !== 'string' || unit.replaceAll(' ', '') !== 'EUR/MWh') {
    throw invalid('Prices are not in EUR/MWh.');
  }
  if (typeof license_info !== 'string' || !license_info.includes(PRICE_SOURCE_CREDIT)) {
    throw invalid(`The licence does not name ${PRICE_SOURCE_CREDIT}.`);
  }

  const byStart = new Map<string, string>();
  unix_seconds.forEach((seconds: unknown, index) => {
    const value: unknown = price[index];
    if (typeof seconds !== 'string' || !/^\d+$/.test(seconds)) {
      throw invalid('A time is not a whole number of seconds.');
    }
    const start = new Date(Number(seconds) * 1000).toISOString();
    if (value === null) return; // Reported as incomplete below.
    if (typeof value !== 'string' || !PRICE_PATTERN.test(value)) {
      throw invalid(`The price at ${start} is not a plain decimal.`);
    }
    if (byStart.has(start)) {
      throw invalid(`The time ${start} appears twice.`);
    }
    byStart.set(start, value);
  });

  // Hourly data also ends here: it is never spread across quarter-hours.
  return periodIntervals(period).map((interval_start) => {
    const eur_per_mwh = byStart.get(interval_start);
    if (eur_per_mwh === undefined) {
      throw new ImportError('PRICE_SOURCE_INCOMPLETE', `No price was published for ${interval_start}.`);
    }
    return { interval_start, eur_per_mwh, is_synthetic: false };
  });
}

/** Makes one request. The job queue does the retries. */
export async function fetchDayAheadPrices(
  period: BillingPeriod,
  fetchImpl: Fetch = fetch,
): Promise<MarketPrice[]> {
  const query = new URLSearchParams({
    bzn: PRICE_ZONE,
    start: period.first_day,
    end: period.last_day,
  });
  let text: string;
  try {
    const response = await fetchImpl(`${PRICE_URL}?${query.toString()}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    text = await response.text();
  } catch (cause) {
    throw new ImportError('PRICE_SOURCE_UNAVAILABLE', 'The price source did not answer.', { cause });
  }
  return parsePriceResponse(text, period);
}
