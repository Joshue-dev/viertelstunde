import { type BillingPeriod, billingDayIntervals, type MarketPrice } from '@viertelstunde/engine';
import { ImportError } from './errors.js';

/** Must be shown wherever these prices appear. It is the publisher for both sources. */
export const PRICE_SOURCE_CREDIT = 'Bundesnetzagentur | SMARD.de';

/** Credit, licence and completeness are only checked for this zone. */
export const PRICE_ZONE = 'DE-LU';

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

export function invalid(message: string): ImportError {
  return new ImportError('PRICE_SOURCE_INVALID', message);
}

export function parseObject(text: string): Record<string, unknown> {
  let body: unknown;
  try {
    body = parseJsonKeepingNumbers(text);
  } catch (cause) {
    throw new ImportError('PRICE_SOURCE_INVALID', 'The price response is not JSON.', { cause });
  }
  if (typeof body !== 'object' || body === null) {
    throw invalid('The price response is not an object.');
  }
  return body as Record<string, unknown>;
}

/** Makes one request with a time limit. The job queue does the retries. */
export async function fetchText(url: string, fetchImpl: Fetch): Promise<string> {
  try {
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return await response.text();
  } catch (cause) {
    throw new ImportError('PRICE_SOURCE_UNAVAILABLE', 'The price source did not answer.', { cause });
  }
}

/** Prices by UTC interval start, as the exact text that the source sent. */
export class PriceTable {
  readonly #byStart = new Map<string, string>();

  add(startMs: number, value: unknown): void {
    const start = new Date(startMs).toISOString();
    if (value === null) return; // Reported as incomplete by `select`.
    if (typeof value !== 'string' || !PRICE_PATTERN.test(value)) {
      throw invalid(`The price at ${start} is not a plain decimal.`);
    }
    if (this.#byStart.has(start)) {
      throw invalid(`The time ${start} appears twice.`);
    }
    this.#byStart.set(start, value);
  }

  /** Fails unless every quarter-hour has its own price, so hourly data fails too. */
  select(period: BillingPeriod): MarketPrice[] {
    return periodIntervals(period).map((interval_start) => {
      const eur_per_mwh = this.#byStart.get(interval_start);
      if (eur_per_mwh === undefined) {
        throw new ImportError(
          'PRICE_SOURCE_INCOMPLETE',
          `No price was published for ${interval_start}.`,
        );
      }
      return { interval_start, eur_per_mwh, is_synthetic: false };
    });
  }
}
