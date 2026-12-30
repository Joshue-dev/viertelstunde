import type { NextRequest } from 'next/server';

const TIMEOUT_MS = 15_000;

function unavailable(): Response {
  return Response.json(
    { error: { code: 'UNREACHABLE', message: 'The service did not answer. Please try again later.' } },
    { status: 502 },
  );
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
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
      redirect: 'error',
    });
    return new Response(await response.text(), {
      status: response.status,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  } catch {
    return unavailable();
  }
}
