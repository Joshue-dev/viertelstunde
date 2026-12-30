'use client';

import type { Amount } from '@viertelstunde/engine';
import type { StatementListItem } from '@/lib/api';
import { periodLabel, signedEur } from '@/lib/format';
import { useChange } from '@/lib/queries';
import { StatusMark } from './evidence';
import { ErrorState, Loading } from './states';
import { Table, Td, Th } from './ui/table';

const PARTS = {
  usage: ['Usage', 'You used more or less electricity.'],
  market_price: ['Market price', 'The average market price changed.'],
  timing: ['Timing', 'You used power in cheaper or dearer quarter-hours.'],
  energy: ['Energy', 'Usage, market price and timing together.'],
  fees: ['Fees', 'Grid, metering, levies and supplier charges.'],
  taxes: ['Taxes', 'Electricity tax and VAT.'],
} as const;

type PartRow = Amount & { code: keyof typeof PARTS };

/** Drawing position only. The label beside the bar shows the exact text. */
function position(row: PartRow): number {
  return Number(row.display_eur ?? '0');
}

function ChangeTable({ rows, total }: { rows: PartRow[]; total: Amount }) {
  const low = Math.min(0, ...rows.map(position));
  const high = Math.max(0, ...rows.map(position));
  const percent = (value: number) => (high === low ? 0 : ((value - low) / (high - low)) * 100);
  return (
    <Table label="Reasons for the change">
      <thead>
        <tr>
          <Th>Reason</Th>
          <Th className="hidden w-1/2 sm:table-cell">
            <span className="sr-only">Bar</span>
          </Th>
          <Th className="text-right">Change</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const value = position(row);
          const [name, meaning] = PARTS[row.code];
          return (
            <tr key={row.code}>
              <Td>
                <span className="font-medium">{name}</span>
                <span className="block text-sm text-quiet">{meaning}</span>
              </Td>
              <Td className="hidden align-middle sm:table-cell">
                <div aria-hidden className="relative h-5">
                  <div
                    className="absolute inset-y-0"
                    style={{
                      left: `${percent(Math.min(0, value))}%`,
                      width: `${percent(Math.max(0, value)) - percent(Math.min(0, value))}%`,
                      background: value < 0 ? 'var(--decrease)' : 'var(--increase)',
                      borderRadius: value < 0 ? '4px 0 0 4px' : '0 4px 4px 0',
                    }}
                  />
                  <div className="absolute -inset-y-3 w-px bg-quiet" style={{ left: `${percent(0)}%` }} />
                </div>
              </Td>
              <Td className="text-right align-middle whitespace-nowrap tabular-nums">{signedEur(row.display_eur)}</Td>
            </tr>
          );
        })}
      </tbody>
      <tfoot>
        <tr className="font-semibold">
          <Td className="border-0">Total change</Td>
          <Td className="hidden border-0 sm:table-cell" />
          <Td className="border-0 text-right whitespace-nowrap tabular-nums">{signedEur(total.display_eur)}</Td>
        </tr>
      </tfoot>
    </Table>
  );
}

interface Props {
  demo: string;
  current: StatementListItem;
  earlier: StatementListItem | undefined;
}

export function ChangePanel({ demo, current, earlier }: Props) {
  const { data, error, refetch } = useChange(demo, current.statement_id, earlier?.statement_id);
  if (earlier === undefined) {
    return <p className="mt-3 text-quiet">There is no earlier bill to compare this one with.</p>;
  }
  if (error !== null) {
    return <ErrorState title="The comparison could not be loaded" error={error} onRetry={() => void refetch()} />;
  }
  if (data === undefined) return <Loading label="Comparing the two bills" />;

  const { attribution, explanation } = data;
  const rows: PartRow[] =
    attribution.status === 'attributed'
      ? attribution.components
      : [
          { code: 'energy', ...attribution.energy_change },
          { code: 'fees', ...attribution.fees_change },
          { code: 'taxes', ...attribution.taxes_change },
        ];
  return (
    <div className="mt-3">
      <p>Compared with {periodLabel(earlier.period)}.</p>
      {!attribution.is_complete && (
        <div className="mt-2 flex flex-wrap gap-x-3 rounded-md bg-panel p-3">
          <StatusMark status="missing" label="Incomplete" />
          <span>Some readings are missing, so this covers only the known part.</span>
        </div>
      )}
      <div className="mt-4">
        <ChangeTable rows={rows} total={attribution.total_change} />
      </div>
      <p className="mt-4 max-w-prose text-sm text-quiet">{attribution.split_order_disclosure}</p>
      <details className="mt-3">
        <summary className="min-h-11 cursor-pointer py-2 text-link">Read this as text</summary>
        <ul className="grid max-w-prose gap-1">
          {explanation.sentences.map((sentence) => (
            <li key={sentence}>{sentence}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}
