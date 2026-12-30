import type { EvidenceStatus, IntervalResult } from '@viertelstunde/engine';

export interface DayGroup {
  day: string;
  intervals: IntervalResult[];
  counts: Record<EvidenceStatus, number>;
}

export function groupByDay(intervals: readonly IntervalResult[]): DayGroup[] {
  const groups = new Map<string, DayGroup>();
  for (const interval of intervals) {
    const group = groups.get(interval.billing_day) ?? {
      day: interval.billing_day,
      intervals: [],
      counts: { final: 0, preliminary: 0, missing: 0 },
    };
    group.intervals.push(interval);
    group.counts[interval.evidence_status] += 1;
    groups.set(interval.billing_day, group);
  }
  return [...groups.values()];
}

/** Opens where the evidence is weakest: a gap first, then a preliminary day. */
export function defaultDay(days: readonly DayGroup[]): DayGroup | undefined {
  return (
    days.find(({ counts }) => counts.missing > 0) ??
    days.find(({ counts }) => counts.preliminary > 0) ??
    days.at(-1)
  );
}

/** First and last interval of each unbroken run of missing readings. */
export function missingRuns(intervals: readonly IntervalResult[]): { from: string; to: string }[] {
  const runs: { from: string; to: string }[] = [];
  intervals.forEach((interval, index) => {
    if (interval.evidence_status !== 'missing') return;
    const current = runs.at(-1);
    if (current !== undefined && intervals[index - 1]?.evidence_status === 'missing') {
      current.to = interval.interval_start;
    } else {
      runs.push({ from: interval.interval_start, to: interval.interval_start });
    }
  });
  return runs;
}
