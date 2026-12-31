/**
 * Shared by the browser and the server. By default the SDK also collects IP addresses,
 * cookies, headers, bodies and click history; none of that is needed here.
 */
export const monitoringOptions = {
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN ?? '',
  enabled: (process.env.NEXT_PUBLIC_SENTRY_DSN ?? '') !== '',
  environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? 'development',
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
  },
  maxBreadcrumbs: 0,
};
