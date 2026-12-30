import * as Sentry from '@sentry/nextjs';
import { monitoringOptions } from './lib/monitoring';

Sentry.init({
  ...monitoringOptions,
  defaultIntegrations: false,
  integrations: [Sentry.globalHandlersIntegration(), Sentry.dedupeIntegration()],
});
