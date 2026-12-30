import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

/** Scrolls sideways on narrow screens. Focusable, so that it scrolls by keyboard too. */
export function Table({ label, className, ...props }: ComponentProps<'table'> & { label: string }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className="relative overflow-x-auto">
      <table className={cn('w-full border-collapse text-left', className)} {...props} />
    </div>
  );
}

export function Th({ className, ...props }: ComponentProps<'th'>) {
  return (
    <th
      scope="col"
      className={cn('border-b border-ink py-2 pr-4 align-bottom font-medium last:pr-0', className)}
      {...props}
    />
  );
}

export function Td({ className, ...props }: ComponentProps<'td'>) {
  return <td className={cn('border-b border-rule py-2 pr-4 align-top last:pr-0', className)} {...props} />;
}
