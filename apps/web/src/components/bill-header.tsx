'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { cn } from '@/lib/cn';
import type { StatementListItem } from '@/lib/api';
import { demoName } from '@/lib/demos';
import { periodLabel } from '@/lib/format';
import { latestVersions } from '@/lib/queries';
import { Select } from './ui/select';

interface Props {
  demo: string;
  screen: 'statement' | 'intervals';
  statements: StatementListItem[];
  selected: StatementListItem;
}

export function BillHeader({ demo, screen, statements, selected }: Props) {
  const router = useRouter();
  const base = `/demos/${encodeURIComponent(demo)}`;
  const address = (name: Props['screen'], id: string) =>
    `${base}${name === 'intervals' ? '/intervals' : ''}?statement=${id}`;
  const latest = new Set(latestVersions(statements).map(({ statement_id }) => statement_id));
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 pt-8">
      <div>
        <p className="text-quiet">
          {demoName(demo)}
          {selected.is_synthetic && ', synthetic data'}
        </p>
        <nav aria-label="Bill views" className="mt-2 flex gap-6">
          {(
            [
              ['statement', 'Bill'],
              ['intervals', 'Quarter-hours'],
            ] as const
          ).map(([name, label]) => (
            <Link
              key={name}
              href={address(name, selected.statement_id)}
              aria-current={screen === name ? 'page' : undefined}
              className={cn(
                'flex min-h-11 items-center border-b-2',
                screen === name ? 'border-ink font-semibold' : 'border-transparent text-link hover:border-rule',
              )}
            >
              {label}
            </Link>
          ))}
        </nav>
      </div>
      <Select
        label="Billing period"
        value={selected.statement_id}
        onChange={(event) => {
          router.push(address(screen, event.target.value));
        }}
      >
        {statements.map((item) => (
          <option key={item.statement_id} value={item.statement_id}>
            {periodLabel(item.period)}
            {latest.has(item.statement_id) ? '' : ` (version ${item.version}, replaced)`}
          </option>
        ))}
      </Select>
    </div>
  );
}
