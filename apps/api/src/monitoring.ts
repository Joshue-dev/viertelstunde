import * as Sentry from '@sentry/node';

/**
 * Reports unexpected errors to Sentry when a DSN is set. Sends the error type and the
 * stack only: messages can hold row values, and by default the SDK also collects IP
 * addresses, headers, cookies and request bodies.
 */
export function startMonitoring(dsn: string | undefined): void {
  if (dsn === undefined || dsn === '') return;
  Sentry.init({
    dsn,
    defaultIntegrations: false,
    integrations: [Sentry.onUncaughtExceptionIntegration(), Sentry.onUnhandledRejectionIntegration()],
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
    maxBreadcrumbs: 0,
    beforeSend: (event) => {
      delete event.request;
      delete event.user;
      delete event.server_name;
      delete event.message;
      for (const exception of event.exception?.values ?? []) exception.value = 'Withheld';
      return event;
    },
  });
}

export interface ErrorContext {
  request_id: string;
  route: string;
  demo: string;
}

/** Does nothing until monitoring is started. */
export function reportError(error: unknown, context: ErrorContext): void {
  Sentry.captureException(error instanceof Error ? error : new Error('Not an error object'), {
    tags: { ...context },
  });
}

export async function stopMonitoring(): Promise<void> {
  await Sentry.close(2_000);
}
