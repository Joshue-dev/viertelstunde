'use client';

import type { IntervalResult } from '@viertelstunde/engine';
import type { ReactNode } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { clockTime, decimalText, zoneName } from '@/lib/format';
import { missingRuns } from '@/lib/intervals';
import { StatusMark } from './evidence';

interface Point {
  start: string;
  /** Drawing positions only. Labels and tooltips read the exact text from `row`. */
  usagePosition: number | null;
  pricePosition: number;
  /** Read by the bars. */
  fill: string;
  row: IntervalResult;
}

function Reading({ row }: { row: IntervalResult }) {
  return (
    <div className="grid gap-1 rounded-md border border-rule bg-ground p-3 text-sm shadow-md">
      <p className="text-quiet">
        {clockTime(row.interval_start)} {zoneName(row.interval_start)}
      </p>
      <p>
        <strong>{row.usage_kwh === null ? 'Unknown' : `${decimalText(row.usage_kwh, 3)} kWh`}</strong> usage
      </p>
      <p>
        <strong>{decimalText(row.eur_per_mwh, 2, 2)} EUR/MWh</strong> market price
      </p>
      <StatusMark status={row.evidence_status} />
    </div>
  );
}

function ChartTooltip({ active, payload }: { active?: boolean; payload?: readonly { payload?: unknown }[] }) {
  const point = payload?.[0]?.payload as Point | undefined;
  return active === true && point !== undefined ? <Reading row={point.row} /> : null;
}

const TICK = { fill: 'var(--quiet)', fontSize: 13 };

function Chart({ title, unit, data, ticks, children }: {
  title: string;
  unit: string;
  data: Point[];
  ticks: string[];
  children: ReactNode;
}) {
  return (
    <figure className="min-w-0">
      <figcaption>
        <span className="font-semibold">{title}</span> <span className="text-quiet">in {unit}</span>
      </figcaption>
      <div role="region" aria-label={`${title} chart`} tabIndex={0} className="mt-2 overflow-x-auto">
        <div className="h-56 min-w-2xl">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} syncId="day" barCategoryGap={1} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--rule)" />
              <XAxis
                dataKey="start"
                scale="band"
                ticks={ticks}
                interval={0}
                tickFormatter={clockTime}
                tick={TICK}
                tickLine={false}
                axisLine={{ stroke: 'var(--quiet)' }}
              />
              <YAxis niceTicks="snap125" tick={TICK} tickLine={false} axisLine={false} width={52} />
              <Tooltip content={ChartTooltip} cursor={{ stroke: 'var(--quiet)', fill: 'transparent' }} isAnimationActive={false} />
              {children}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
    </figure>
  );
}

/** Two charts on one time axis. Two scales are never mixed in one chart. */
export function IntervalCharts({ intervals }: { intervals: IntervalResult[] }) {
  const data = intervals.map(
    (row): Point => ({
      start: row.interval_start,
      usagePosition: row.usage_kwh === null ? null : Number(row.usage_kwh),
      pricePosition: Number(row.eur_per_mwh),
      fill: row.evidence_status === 'preliminary' ? 'url(#preliminary)' : 'var(--usage)',
      row,
    }),
  );
  const ticks = intervals
    .map(({ interval_start }) => interval_start)
    .filter((start) => /^(00|03|06|09|12|15|18|21):00$/.test(clockTime(start)));
  return (
    <div className="grid gap-8">
      <svg aria-hidden width="0" height="0" className="absolute">
        <defs>
          <pattern id="preliminary" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="4" height="4" fill="var(--usage-soft)" />
            <rect width="2" height="4" fill="var(--usage)" />
          </pattern>
          <pattern id="missing" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
            <rect width="1.5" height="7" fill="var(--gap)" />
          </pattern>
        </defs>
      </svg>
      <Chart title="Usage" unit="kWh per quarter-hour" data={data} ticks={ticks}>
        {missingRuns(intervals).map(({ from, to }) => (
          <ReferenceArea key={from} x1={from} x2={to} fill="url(#missing)" fillOpacity={1} stroke="var(--gap)" />
        ))}
        <Bar dataKey="usagePosition" maxBarSize={24} radius={[3, 3, 0, 0]} isAnimationActive={false} />
      </Chart>
      <Chart title="Market price" unit="EUR/MWh" data={data} ticks={ticks}>
        <ReferenceLine y={0} stroke="var(--quiet)" />
        <Line
          dataKey="pricePosition"
          type="stepAfter"
          stroke="var(--price)"
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 5, stroke: 'var(--ground)', strokeWidth: 2 }}
          isAnimationActive={false}
        />
      </Chart>
    </div>
  );
}
