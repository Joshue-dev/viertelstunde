import type { EvidenceStatus } from '@viertelstunde/engine';
import { cn } from '@/lib/cn';
import type { StoredStatement } from '@/lib/api';
import { decimalText } from '@/lib/format';

const FILL: Record<EvidenceStatus, string> = {
  final: 'fill-final',
  preliminary: 'fill-preliminary',
  missing: 'fill-missing',
};

const NAME: Record<EvidenceStatus, string> = {
  final: 'Final',
  preliminary: 'Preliminary',
  missing: 'Missing',
};

export const STATUSES = ['final', 'preliminary', 'missing'] as const;

/** Always a pattern and a word, never colour alone. */
export function StatusMark({ status, label }: { status: EvidenceStatus; label?: string }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span aria-hidden className={cn('size-3.5 shrink-0 rounded-[3px]', FILL[status])} />
      {label ?? NAME[status]}
    </span>
  );
}

export function EvidenceBar({ evidence }: { evidence: StoredStatement['evidence'] }) {
  const present = STATUSES.filter((status) => evidence[status].interval_count > 0);
  return (
    <div>
      {/* The list below carries the same facts as text. Small parts stay visible. */}
      <div aria-hidden className="flex h-7 gap-0.5">
        {present.map((status) => (
          <div
            key={status}
            className={cn('min-w-3 rounded', FILL[status])}
            style={{ flexGrow: evidence[status].interval_count, flexBasis: 0 }}
          />
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-8 gap-y-2">
        {present.map((status) => (
          <li key={status}>
            <StatusMark status={status} />
            <span className="block text-quiet">
              {decimalText(String(evidence[status].interval_count), 0)} quarter-hours,{' '}
              {evidence[status].usage_kwh === null
                ? 'usage unknown'
                : `${decimalText(evidence[status].usage_kwh, 3)} kWh`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
