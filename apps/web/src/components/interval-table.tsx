'use client';

import {
  type ColumnFiltersState,
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  useReactTable,
} from '@tanstack/react-table';
import type { EvidenceStatus, IntervalResult } from '@viertelstunde/engine';
import { useState } from 'react';
import { clockTime, decimalText, UNKNOWN, zoneName } from '@/lib/format';
import { STATUSES, StatusMark } from './evidence';
import { Select } from './ui/select';
import { Table, Td, Th } from './ui/table';

const column = createColumnHelper<IntervalResult>();
const COLUMNS = [
  column.accessor('interval_start', {
    header: 'Starts at',
    cell: (cell) => `${clockTime(cell.getValue())} ${zoneName(cell.getValue())}`,
  }),
  column.accessor('evidence_status', {
    header: 'Evidence',
    filterFn: 'equalsString',
    cell: (cell) => <StatusMark status={cell.getValue()} />,
  }),
  column.accessor('usage_kwh', {
    header: 'Usage (kWh)',
    cell: (cell) => decimalText(cell.getValue(), 3, 3),
  }),
  column.accessor('eur_per_mwh', {
    header: 'Market price (EUR/MWh)',
    cell: (cell) => decimalText(cell.getValue(), 2, 2),
  }),
  column.accessor('energy_cost_eur', {
    header: 'Energy cost (EUR)',
    // Quarter-hours cost fractions of a cent, so more places are shown than on the bill.
    cell: (cell) => decimalText(cell.getValue(), 5, 5),
  }),
];
const NUMERIC = new Set(['usage_kwh', 'eur_per_mwh', 'energy_cost_eur']);

const OPTIONS: Record<EvidenceStatus, string> = {
  final: 'Final',
  preliminary: 'Preliminary',
  missing: 'Missing',
};

export function IntervalTable({ intervals }: { intervals: IntervalResult[] }) {
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  // eslint-disable-next-line react-hooks/incompatible-library -- The React Compiler is not used.
  const table = useReactTable({
    data: intervals,
    columns: COLUMNS,
    state: { columnFilters },
    onColumnFiltersChange: setColumnFilters,
    getRowId: (row) => row.interval_start,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });
  const status = table.getColumn('evidence_status');
  const { rows } = table.getRowModel();
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end gap-4">
        <Select
          label="Show evidence"
          value={(status?.getFilterValue() as string | undefined) ?? ''}
          onChange={(event) => {
            status?.setFilterValue(event.target.value === '' ? undefined : event.target.value);
          }}
        >
          <option value="">All</option>
          {STATUSES.map((value) => (
            <option key={value} value={value}>
              {OPTIONS[value]}
            </option>
          ))}
        </Select>
        <p role="status" className="pb-2.5 text-quiet">
          {rows.length} of {intervals.length} quarter-hours
        </p>
      </div>
      {rows.length === 0 ? (
        <p className="rounded-md bg-panel p-6">No quarter-hours on this day have this status.</p>
      ) : (
        <Table label="Quarter-hours" className="min-w-xl">
          <thead>
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => (
                  <Th key={header.id} className={NUMERIC.has(header.column.id) ? 'text-right' : ''}>
                    {flexRender(header.column.columnDef.header, header.getContext())}
                  </Th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                {row.getVisibleCells().map((cell) => (
                  <Td
                    key={cell.id}
                    className={
                      NUMERIC.has(cell.column.id)
                        ? `text-right tabular-nums ${cell.getValue() === null ? 'text-quiet' : ''}`
                        : 'whitespace-nowrap tabular-nums'
                    }
                  >
                    {cell.getValue() === null
                      ? UNKNOWN
                      : flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </Td>
                ))}
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
