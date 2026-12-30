import * as Sentry from '@sentry/nextjs';
import { monitoringOptions } from './lib/monitoring';

export function register(): void {
  Sentry.init({ ...monitoringOptions, defaultIntegrations: false, includeServerName: false });
}

export function onRequestError(error: unknown): void {
  // The SDK's own handler would attach the request.
  Sentry.captureException(error);
}
