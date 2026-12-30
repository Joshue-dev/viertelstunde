import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { fetchDayAheadPrices } from '../src/market-prices.js';
import type { Fetch } from '../src/price-source.js';
import { parseWeeks, selectWeeks } from '../src/smard.js';
import { priceResponse } from './helpers.js';

/** Recorded from SMARD.de on 2026-12-30. Source: Bundesnetzagentur | SMARD.de, CC BY 4.0. */
const WEEK = readFileSync(new URL('./fixtures/smard-de-lu-2026-10-19.json', import.meta.url), 'utf8');
const WEEK_START = 1_792_360_800_000;
const DAY_MS = 24 * 60 * 60 * 1000;
const INDEX = JSON.stringify({
  timestamps: [WEEK_START - 7 * DAY_MS, WEEK_START, WEEK_START + 7 * DAY_MS + 60 * 60 * 1000],
});

const day = (value: string) => ({ first_day: value, last_day: value });
const CLOCK_CHANGE = day('2026-10-25');

describe('SMARD prices', () => {
  it('reads a recorded week, including the day with 100 quarter-hours', () => {
    expect(parseWeeks([WEEK], { first_day: '2026-10-19', last_day: '2026-10-25' })).toHaveLength(676);
    const prices = parseWeeks([WEEK], CLOCK_CHANGE);
    expect(prices).toHaveLength(100);
    expect(prices[0]?.interval_start).toBe('2026-10-24T22:00:00.000Z');
    expect(WEEK).toContain(`[${Date.parse('2026-10-24T22:00:00Z')},${prices[0]?.eur_per_mwh ?? ''}]`);
  });

  it('selects only the weekly files that overlap the period', () => {
    expect(selectWeeks(INDEX, CLOCK_CHANGE)).toEqual([WEEK_START]);
    expect(selectWeeks(INDEX, { first_day: '2026-10-18', last_day: '2026-10-19' })).toEqual([
      WEEK_START - 7 * DAY_MS,
      WEEK_START,
    ]);
    expect(selectWeeks(INDEX, day('2026-10-26'))).toEqual([WEEK_START + 7 * DAY_MS + 60 * 60 * 1000]);
  });

  it('never fills a gap', () => {
    const start = Date.parse('2026-10-24T22:00:00Z');
    const gap = WEEK.replace(new RegExp(`\\[${start},[^\\]]+\\]`), `[${start},null]`);
    expect(gap).not.toBe(WEEK);
    for (const texts of [[gap], []]) {
      expect(() => parseWeeks(texts, CLOCK_CHANGE)).toThrow(
        expect.objectContaining({ code: 'PRICE_SOURCE_INCOMPLETE' }),
      );
    }
  });

  it.each([
    ['another shape', '{"series":{}}'],
    ['a row that is not a pair', `{"series":[[${WEEK_START}]]}`],
    ['text as a price', `{"series":[[${WEEK_START},"n/a"]]}`],
    ['a repeated time', `{"series":[[${WEEK_START},1],[${WEEK_START},1]]}`],
  ])('rejects %s', (_, text) => {
    expect(() => parseWeeks([text], CLOCK_CHANGE)).toThrow(
      expect.objectContaining({ code: 'PRICE_SOURCE_INVALID' }),
    );
  });
});

describe('choice of price source', () => {
  const respond = (energyCharts: () => Response) =>
    vi.fn<Fetch>((url) => {
      if (url.startsWith('https://api.energy-charts.info/')) return Promise.resolve(energyCharts());
      if (url.endsWith('/index_quarterhour.json')) return Promise.resolve(new Response(INDEX));
      if (url.endsWith(`_quarterhour_${WEEK_START}.json`)) return Promise.resolve(new Response(WEEK));
      return Promise.resolve(new Response('', { status: 404 }));
    });
  const down = () => new Response('', { status: 503 });

  it('uses only Energy-Charts while it works', async () => {
    const fetchImpl = respond(() => new Response(priceResponse(CLOCK_CHANGE)));
    expect(await fetchDayAheadPrices(CLOCK_CHANGE, fetchImpl)).toMatchObject({ source: 'energy-charts' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('uses SMARD when Energy-Charts does not answer', async () => {
    const result = await fetchDayAheadPrices(CLOCK_CHANGE, respond(down));
    expect(result).toEqual({ source: 'smard', prices: parseWeeks([WEEK], CLOCK_CHANGE) });
  });

  it('does not hide a wrong or incomplete Energy-Charts answer', async () => {
    const gap = priceResponse(CLOCK_CHANGE, () => 'null');
    for (const [text, code] of [
      ['[]', 'PRICE_SOURCE_INVALID'],
      [gap, 'PRICE_SOURCE_INCOMPLETE'],
    ] as const) {
      const fetchImpl = respond(() => new Response(text));
      await expect(fetchDayAheadPrices(CLOCK_CHANGE, fetchImpl)).rejects.toMatchObject({ code });
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    }
  });

  it('reports a failure when both are down', async () => {
    await expect(
      fetchDayAheadPrices(CLOCK_CHANGE, () => Promise.resolve(down())),
    ).rejects.toMatchObject({ code: 'PRICE_SOURCE_UNAVAILABLE' });
  });
});
