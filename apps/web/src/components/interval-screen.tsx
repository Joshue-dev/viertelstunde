'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { dayLabel, longDayLabel } from '@/lib/format';
import { type DayGroup, defaultDay, groupByDay } from '@/lib/intervals';
import { useIntervals, useStatements } from '@/lib/queries';
import { BillHeader } from './bill-header';
import { STATUSES, StatusMark } from './evidence';
import { IntervalCharts } from './interval-charts';
import { IntervalTable } from './interval-table';
import { Empty, ErrorState, Loading } from './states';
import { Button } from './ui/button';
import { Select } from './ui/select';

const LENGTH_NOTE: Record<number, string> = {
  92: 'The clocks went forward, so this day has 92 quarter-hours.',
  100: 'The clocks went back, so this day has 100 quarter-hours. The hour from 02:00 appears twice.',
};

function dayOption({ day, counts }: DayGroup): string {
  const notes = [
    ...(counts.missing > 0 ? [`${counts.missing} missing`] : []),
    ...(counts.preliminary > 0 ? [`${counts.preliminary} preliminary`] : []),
  ];
  return notes.length === 0 ? dayLabel(day) : `${dayLabel(day)}: ${notes.join(', ')}`;
}

function Days({ days, day, onSelect }: {
  days: DayGroup[];
  day: string | undefined;
  onSelect: (day: string) => void;
}) {
  const selected = day === undefined ? defaultDay(days) : days.find((group) => group.day === day);
  if (selected === undefined) {
    return <Empty title="Day not found">This day is not part of the billing period.</Empty>;
  }
  const index = days.indexOf(selected);
  const previous = days[index - 1];
  const next = days[index + 1];
  const note = LENGTH_NOTE[selected.intervals.length];
  return (
    <>
      <div className="flex flex-wrap items-end gap-3 pt-8">
        <Button
          size="icon"
          aria-label="Previous day"
          disabled={previous === undefined}
          onClick={() => {
            if (previous !== undefined) onSelect(previous.day);
          }}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <Select
          label="Day"
          value={selected.day}
          onChange={(event) => {
            onSelect(event.target.value);
          }}
        >
          {days.map((group) => (
            <option key={group.day} value={group.day}>
              {dayOption(group)}
            </option>
          ))}
        </Select>
        <Button
          size="icon"
          aria-label="Next day"
          disabled={next === undefined}
          onClick={() => {
            if (next !== undefined) onSelect(next.day);
          }}
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>
      <h1 className="mt-6 text-3xl font-semibold sm:text-4xl">{longDayLabel(selected.day)}</h1>
      <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1">
        {STATUSES.filter((status) => selected.counts[status] > 0).map((status) => (
          <li key={status}>
            <StatusMark status={status} label={`${selected.counts[status]} ${status}`} />
          </li>
        ))}
      </ul>
      {note !== undefined && <p className="mt-2">{note}</p>}
      <div className="mt-8">
        <IntervalCharts intervals={selected.intervals} />
      </div>
      <section className="pt-12" aria-labelledby="table">
        <h2 id="table" className="mb-3 text-2xl font-semibold">
          Every quarter-hour
        </h2>
        <IntervalTable key={selected.day} intervals={selected.intervals} />
      </section>
    </>
  );
}

interface Props {
  demo: string;
  statementId: string | undefined;
  day: string | undefined;
}

export function IntervalScreen({ demo, statementId, day }: Props) {
  const router = useRouter();
  const { query, statements, selected } = useStatements(demo, statementId);
  const { data: intervals, error, refetch } = useIntervals(demo, selected?.statement_id);
  const days = useMemo(() => groupByDay(intervals ?? []), [intervals]);

  if (query.error !== null) {
    return (
      <ErrorState title="The bills could not be loaded" error={query.error} onRetry={() => void query.refetch()} />
    );
  }
  if (query.data === undefined) return <Loading label="Loading the bills" />;
  if (statements.length === 0) {
    return <Empty title="No bills yet">Nothing has been calculated for this household.</Empty>;
  }
  if (selected === undefined) {
    return <Empty title="Bill not found">This household has no bill with this address.</Empty>;
  }
  return (
    <>
      <BillHeader demo={demo} screen="intervals" statements={statements} selected={selected} />
      {error !== null ? (
        <ErrorState title="The quarter-hours could not be loaded" error={error} onRetry={() => void refetch()} />
      ) : intervals === undefined ? (
        <Loading label="Loading the quarter-hours" />
      ) : intervals.length === 0 ? (
        <Empty title="No quarter-hours">This bill has no quarter-hours to show.</Empty>
      ) : (
        <Days
          days={days}
          day={day}
          onSelect={(value) => {
            router.push(
              `/demos/${encodeURIComponent(demo)}/intervals?statement=${selected.statement_id}&day=${value}`,
              { scroll: false },
            );
          }}
        />
      )}
    </>
  );
}
