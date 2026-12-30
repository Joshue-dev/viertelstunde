import { describe, expect, it } from 'vitest';
import { fetchEnergyChartsPrices, parsePriceResponse } from '../src/energy-charts.js';
import { periodIntervals } from '../src/price-source.js';
import { priceResponse } from './helpers.js';

const day = (value: string) => ({ first_day: value, last_day: value });
const DAY = day('2026-02-10');

describe('Energy-Charts prices', () => {
  it.each([
    ['2026-02-10', 96],
    ['2026-03-29', 92],
    ['2026-10-25', 100],
  ])('accepts a complete %s with %i intervals', (value, count) => {
    expect(parsePriceResponse(priceResponse(day(value)), day(value))).toHaveLength(count);
  });

  it('keeps the exact digits, including those a JavaScript number would lose', () => {
    const text = priceResponse(DAY, (index) => (index === 0 ? '-0.12345678901234567890' : '100.10'));
    const prices = parsePriceResponse(text, DAY);
    expect(prices[0]).toEqual({
      interval_start: '2026-02-09T23:00:00.000Z',
      eur_per_mwh: '-0.12345678901234567890',
      is_synthetic: false,
    });
    expect(prices[1]?.eur_per_mwh).toBe('100.10');
  });

  it('ignores prices outside the requested period', () => {
    const wide = priceResponse({ first_day: '2026-02-09', last_day: '2026-02-11' });
    expect(parsePriceResponse(wide, DAY).map((row) => row.interval_start)).toEqual(periodIntervals(DAY));
  });

  it('never fills a gap or spreads hourly prices', () => {
    const gap = priceResponse(DAY, (index) => (index === 5 ? 'null' : '1'));
    const hourly = priceResponse(DAY, () => '1', (index) => index % 4 === 0);
    for (const text of [gap, hourly]) {
      expect(() => parsePriceResponse(text, DAY)).toThrow(
        expect.objectContaining({ code: 'PRICE_SOURCE_INCOMPLETE' }),
      );
    }
  });

  it.each([
    ['text that is not JSON', '<html>'],
    ['another shape', '[]'],
    ['another unit', priceResponse(DAY).replace('EUR / MWh', 'EUR / kWh')],
    ['another licence', priceResponse(DAY).replace('SMARD.de', 'Other')],
    ['text as a price', priceResponse(DAY, () => '"n/a"')],
    ['exponent notation', priceResponse(DAY, () => '1e2')],
  ])('rejects %s', (_, text) => {
    expect(() => parsePriceResponse(text, DAY)).toThrow(
      expect.objectContaining({ code: 'PRICE_SOURCE_INVALID' }),
    );
  });

  it('asks for the period with a time limit and reports failures', async () => {
    const calls: string[] = [];
    const prices = await fetchEnergyChartsPrices(DAY, (url, { signal }) => {
      calls.push(url);
      expect(signal).toBeInstanceOf(AbortSignal);
      return Promise.resolve(new Response(priceResponse(DAY)));
    });
    expect(prices).toHaveLength(96);
    expect(calls).toEqual([
      'https://api.energy-charts.info/price?bzn=DE-LU&start=2026-02-10&end=2026-02-10',
    ]);

    const unavailable = { code: 'PRICE_SOURCE_UNAVAILABLE' };
    await expect(
      fetchEnergyChartsPrices(DAY, () => Promise.resolve(new Response('', { status: 503 }))),
    ).rejects.toMatchObject(unavailable);
    await expect(
      fetchEnergyChartsPrices(DAY, () => Promise.reject(new Error('timeout'))),
    ).rejects.toMatchObject(unavailable);
  });
});
