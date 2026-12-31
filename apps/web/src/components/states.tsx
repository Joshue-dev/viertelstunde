'use client';

import { type ReactNode, useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';
import { Button } from './ui/button';

const SLOW_AFTER_MS = 5_000;

export function Loading({ label }: { label: string }) {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsSlow(true);
    }, SLOW_AFTER_MS);
    return () => {
      clearTimeout(timer);
    };
  }, []);
  return (
    <div role="status" className="grid gap-3 py-8">
      <p className="text-quiet">{label}</p>
      {isSlow && <p>The demo sleeps when nobody uses it. Waking it can take about a minute.</p>}
      <div aria-hidden className="h-8 w-56 animate-pulse rounded bg-panel motion-reduce:animate-none" />
      <div aria-hidden className="h-40 animate-pulse rounded bg-panel motion-reduce:animate-none" />
    </div>
  );
}

export function ErrorState({ title, error, onRetry }: { title: string; error: Error; onRetry: () => void }) {
  const isMissing = error instanceof ApiError && error.code === 'NOT_FOUND';
  return (
    <div role="alert" className="my-8 grid justify-items-start gap-3 rounded-md bg-panel p-6">
      <h2 className="text-xl font-semibold">{title}</h2>
      <p>{error instanceof ApiError ? error.message : 'Something went wrong. Please try again later.'}</p>
      {!isMissing && <Button onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="my-8 grid gap-2 rounded-md bg-panel p-6">
      <h2 className="text-xl font-semibold">{title}</h2>
      <p>{children}</p>
    </div>
  );
}
