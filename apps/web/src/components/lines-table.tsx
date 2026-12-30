import { Fragment } from 'react';
import type { StoredStatement } from '@/lib/api';
import { eur, lineName, quantityText, rateText } from '@/lib/format';
import { STATUSES, StatusMark } from './evidence';
import { Table, Td, Th } from './ui/table';

const GROUPS = [
  ['energy', 'Energy', 'energy'],
  ['fee', 'Fees', 'fees'],
  ['tax', 'Taxes', 'taxes'],
] as const;

type Line = StoredStatement['lines'][number];

/** Says "partly" unless every reading behind the line has the weakest status. */
function Evidence({ line }: { line: Line }) {
  if (line.interval_counts === null) return <span className="text-quiet">Not metered</span>;
  const { evidence_status: status, interval_counts: counts } = line;
  const isPartial = STATUSES.some((other) => other !== status && counts[other] > 0);
  return isPartial ? <StatusMark status={status} label={`Partly ${status}`} /> : <StatusMark status={status} />;
}

function Source({ line }: { line: Line }) {
  if (line.category === 'energy') return <>Market prices</>;
  if (line.source_url?.startsWith('https://') !== true) return <>Synthetic tariff</>;
  return (
    <a href={line.source_url} target="_blank" rel="noreferrer" className="text-link underline">
      {new URL(line.source_url).hostname.replace(/^www\./, '')}
      <span className="sr-only"> (source for {lineName(line.code)}, opens in a new tab)</span>
    </a>
  );
}

export function LinesTable({ statement }: { statement: StoredStatement }) {
  return (
    <Table label="Bill lines">
      <thead>
        <tr>
          <Th>Item</Th>
          <Th className="hidden text-right md:table-cell">Quantity</Th>
          <Th className="hidden text-right md:table-cell">Rate</Th>
          <Th className="hidden md:table-cell">Evidence</Th>
          <Th className="hidden md:table-cell">Source</Th>
          <Th className="text-right">Amount</Th>
        </tr>
      </thead>
      <tbody>
        {GROUPS.map(([category, title, key]) => (
          <Fragment key={category}>
            <tr>
              <th scope="rowgroup" className="border-b border-rule pt-6 pb-2 font-semibold">
                {title}
              </th>
              {/* Spans the columns that narrow screens hide. */}
              <td colSpan={4} className="hidden border-b border-rule md:table-cell" />
              <td className="border-b border-rule pt-6 pb-2 text-right font-semibold tabular-nums">
                {eur(statement[key].display_eur)}
              </td>
            </tr>
            {statement.lines
              .filter((line) => line.category === category)
              .map((line) => (
                <tr key={`${line.tariff_version_id ?? ''}${line.code}${line.first_day}`}>
                  <Td>
                    {lineName(line.code)}
                    {/* On narrow screens the other columns move under the name. */}
                    <div className="mt-1 grid justify-items-start gap-1 text-sm text-quiet md:hidden">
                      <span>
                        {quantityText(line)} at {rateText(line)}
                      </span>
                      <Evidence line={line} />
                      <Source line={line} />
                    </div>
                  </Td>
                  <Td className="hidden text-right tabular-nums md:table-cell">{quantityText(line)}</Td>
                  <Td className="hidden text-right tabular-nums md:table-cell">{rateText(line)}</Td>
                  <Td className="hidden md:table-cell">
                    <Evidence line={line} />
                  </Td>
                  <Td className="hidden md:table-cell">
                    <Source line={line} />
                  </Td>
                  <Td className="text-right tabular-nums">{eur(line.display_eur)}</Td>
                </tr>
              ))}
          </Fragment>
        ))}
      </tbody>
      <tfoot>
        <tr className="text-lg font-semibold">
          <td className="pt-4 pr-4 md:whitespace-nowrap">
            {statement.is_complete ? 'Recomputed total' : 'Recomputed total, known part only'}
          </td>
          <td colSpan={4} className="hidden md:table-cell" />
          <td className="pt-4 text-right tabular-nums">{eur(statement.total.display_eur)}</td>
        </tr>
      </tfoot>
    </Table>
  );
}
