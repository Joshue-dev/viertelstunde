import { type ComponentProps, useId } from 'react';
import { cn } from '@/lib/cn';

export function Select({ label, className, ...props }: ComponentProps<'select'> & { label: string }) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-sm text-quiet">
        {label}
      </label>
      <select
        id={id}
        className={cn('min-h-11 max-w-full rounded-md border border-rule bg-ground px-3', className)}
        {...props}
      />
    </div>
  );
}
