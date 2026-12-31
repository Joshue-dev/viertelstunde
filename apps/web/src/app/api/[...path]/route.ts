import { captureException } from '@sentry/nextjs';
import type { NextRequest } from 'next/server';

/** The API's host puts it to sleep when idle, and waking it takes about a minute. */
const TIMEOUT_MS = 80_000;
/** Seconds Vercel lets this route run. Next.js requires a plain number here. */
export const maxDuration = 90;

function unavailable(): Response {
  return Response.json(
    { error: { code: 'UNREACHABLE', message: 'The service did not answer. Please try again later.' } },
    { status: 502 },
  );
}

/**
 * Names the visitor to the API's rate limit, which otherwise sees only this server.
 * Vercel sets the address itself and drops one sent by the visitor.
 */
function visitorHeaders(request: NextRequest): Record<string, string> {
  const secret = process.env['WEB_PROXY_SECRET'];
  const ip = request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim();
  if (secret === undefined || secret === '' || ip === undefined) return {};
  return { 'x-web-proxy-secret': secret, 'x-web-visitor-ip': ip };
}

/**
 * Passes reads on to the API, so the browser needs no cross-origin access. The address
 * is read at run time, so one build works in every environment. Only GET exists.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const base = process.env['API_URL'] ?? 'http://127.0.0.1:8080';
  const path = request.nextUrl.pathname.replace(/^\/api/, '');
  try {
    const response = await fetch(`${base}${path}${request.nextUrl.search}`, {
      headers: visitorHeaders(request),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
      redirect: 'error',
    });
    return new Response(await response.text(), {
      status: response.status,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  } catch (error) {
    captureException(error);
    return unavailable();
  }
}
