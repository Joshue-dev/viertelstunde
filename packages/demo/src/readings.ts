import { createHash } from 'node:crypto';
import type { BillingPeriod, MeterReading } from '@viertelstunde/engine';
import { periodIntervals } from '@viertelstunde/imports';
import { Decimal } from 'decimal.js';

/** Invented household profile: kWh per quarter-hour for each Berlin clock hour. */
const PROFILE_KWH = [
  '0.045', '0.040', '0.038', '0.038', '0.040', '0.050', '0.085', '0.120',
  '0.110', '0.090', '0.085', '0.095', '0.125', '0.105', '0.085', '0.080',
  '0.095', '0.135', '0.180', '0.195', '0.175', '0.140', '0.095', '0.060',
];

const VARIATION = ['0.70', '0.80', '0.90', '0.95', '1.05', '1.10', '1.20', '1.30'];

const berlinHour = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Berlin',
  hourCycle: 'h23',
  hour: '2-digit',
});

export interface ReadingPlan {
  /** Makes each household different, and every run the same. */
  seed: string;
  level: string;
  recorded_at: string;
}

function pick(values: readonly string[], index: number): string {
  const value = values[index];
  if (value === undefined) throw new Error(`No value at ${index}.`);
  return value;
}

/** Complete, final, synthetic readings. The same plan always gives the same rows. */
export function syntheticReadings(period: BillingPeriod, plan: ReadingPlan): MeterReading[] {
  return periodIntervals(period).map((interval_start) => {
    const byte = createHash('sha256').update(`${plan.seed}:${interval_start}`).digest().readUInt8(0);
    const hour = Number.parseInt(berlinHour.format(new Date(interval_start)), 10);
    const usage = new Decimal(pick(PROFILE_KWH, hour))
      .times(pick(VARIATION, byte % VARIATION.length))
      .times(plan.level)
      .toDecimalPlaces(3);
    return {
      interval_start,
      usage_kwh: usage.toFixed(3),
      status: 'final',
      recorded_at: plan.recorded_at,
      is_synthetic: true,
    };
  });
}
