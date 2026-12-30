'use client';

import { captureException } from '@sentry/nextjs';
import { useEffect } from 'react';
import { ErrorState } from '@/components/states';

export default function PageError({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => {
    captureException(error);
  }, [error]);
  return <ErrorState title="This page could not be shown" error={error} onRetry={reset} />;
}
