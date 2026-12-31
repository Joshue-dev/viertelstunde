import * as Sentry from '@sentry/node';

const STACK_LINE = /^ {4}at /;
const LOCATED_FRAME = /^ {4}at .*:\d+:\d+\)?$/;

/**
 * Keeps only the frames of a stack. A stack starts with the message, and Sentry's parser
 * would accept some lines of a multi-line message as frames, which would leak row values.
 */
function framesOnly(stack: string): string {
  const lines = stack.split('\n');
  const frames = lines.slice(lines.findLastIndex((line) => !STACK_LINE.test(line)) + 1);
  return frames.filter((line) => LOCATED_FRAME.test(line)).join('\n');
}

/**
 * Reports unexpected errors to Sentry when a DSN is set. Sends the error type and the
 * stack only: messages can hold row values, and by default the SDK also collects IP
 * addresses, headers, cookies and request bodies.
 */
export function startMonitoring(dsn: string | undefined, environment: string): void {
  if (dsn === undefined || dsn === '') return;
  Sentry.init({
    dsn,
    environment,
    // Skips no lines: the message lines that Sentry would skip are already gone.
    stackParser: (stack, _skipFirstLines, framesToPop) =>
      Sentry.defaultStackParser(framesOnly(stack), 0, framesToPop),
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
