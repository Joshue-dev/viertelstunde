import type { NextConfig } from 'next';

const config: NextConfig = {
  poweredByHeader: false,
  // Vercel sets VERCEL_ENV while building. A build anywhere else reports as development.
  env: { NEXT_PUBLIC_SENTRY_ENVIRONMENT: process.env['VERCEL_ENV'] ?? 'development' },
};

export default config;
