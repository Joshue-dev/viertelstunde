import type { BillingPeriod, MeterReading } from '@viertelstunde/engine';
import { BERLIN_GRID, type DemoSchedule, MUNICH_GRID } from './tariffs.js';

export interface DemoMonth {
  period: BillingPeriod;
  level: string;
  recorded_at: string;
  /** Statuses and gaps as they reach the database. */
  observe: (readings: MeterReading[]) => MeterReading[];
}

export interface Scenario {
  slug: string;
  name: string;
  contract_reference: string;
  grid: DemoSchedule[];
  /** The concession fee the synthetic supplier bills. Null means the correct one. */
  billed_concession_ct_per_kwh: string | null;
  months: DemoMonth[];
}

/** Fixed, so that every seed gives the same statements. */
export const AS_OF = '2026-11-10T00:00:00Z';

const SEPTEMBER = {
  period: { first_day: '2026-09-01', last_day: '2026-09-30' },
  level: '1',
  recorded_at: '2026-10-05T00:00:00Z',
};
/** Includes 25 October, the day with 100 quarter-hours. */
const OCTOBER = {
  period: { first_day: '2026-10-01', last_day: '2026-10-31' },
  level: '1.15',
  recorded_at: '2026-11-05T00:00:00Z',
};

const unchanged = (readings: MeterReading[]) => readings;

function preliminaryFrom(start: string) {
  return (reading: MeterReading): MeterReading =>
    reading.interval_start >= start ? { ...reading, status: 'preliminary' } : reading;
}

function isBetween(value: string, from: string, before: string): boolean {
  return value >= from && value < before;
}

export const SCENARIOS: Scenario[] = [
  {
    slug: 'berlin',
    name: 'Berlin household',
    contract_reference: 'Synthetic household, Berlin',
    grid: BERLIN_GRID,
    billed_concession_ct_per_kwh: null,
    months: [
      { ...SEPTEMBER, observe: unchanged },
      { ...OCTOBER, observe: unchanged },
    ],
  },
  {
    slug: 'munich',
    name: 'Munich household',
    contract_reference: 'Synthetic household, Munich',
    grid: MUNICH_GRID,
    // The rate for basic-supply customers, wrongly billed to a special contract.
    billed_concession_ct_per_kwh: '2.39',
    months: [
      {
        ...SEPTEMBER,
        // 29 and 30 September in Berlin time: 192 intervals.
        observe: (readings) => readings.map(preliminaryFrom('2026-09-28T22:00:00.000Z')),
      },
      {
        ...OCTOBER,
        // Missing: four hours on 14 October, and the repeated hour on 25 October.
        // Preliminary: 30 and 31 October.
        observe: (readings) =>
          readings
            .filter(
              ({ interval_start }) =>
                !isBetween(interval_start, '2026-10-14T08:00:00.000Z', '2026-10-14T12:00:00.000Z') &&
                !isBetween(interval_start, '2026-10-25T01:00:00.000Z', '2026-10-25T02:00:00.000Z'),
            )
            .map(preliminaryFrom('2026-10-29T23:00:00.000Z')),
      },
    ],
  },
];
