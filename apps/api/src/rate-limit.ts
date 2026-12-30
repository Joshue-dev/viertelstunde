import { timingSafeEqual, createHash } from 'node:crypto';
import { isIP } from 'node:net';
import { normalizeIP } from '@fastify/rate-limit';
import type { FastifyRequest } from 'fastify';

export const PROXY_SECRET_HEADER = 'x-web-proxy-secret';
export const VISITOR_HEADER = 'x-web-visitor-ip';

/** One screen needs about six requests. */
export const DEFAULT_REQUESTS_PER_MINUTE = 120;

function isSameSecret(given: string, expected: string): boolean {
  const hash = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(given), hash(expected));
}

/**
 * Who a request counts against. All web visitors arrive from the web server's address,
 * so the web server names the visitor. Only a caller with the shared secret is believed.
 */
export function clientKey(request: FastifyRequest, proxySecret: string | undefined): string {
  const secret = request.headers[PROXY_SECRET_HEADER];
  const visitor = request.headers[VISITOR_HEADER];
  const isWebServer =
    proxySecret !== undefined &&
    proxySecret !== '' &&
    typeof secret === 'string' &&
    isSameSecret(secret, proxySecret);
  const ip = isWebServer && typeof visitor === 'string' && isIP(visitor) !== 0 ? visitor : request.ip;
  // One IPv6 customer usually holds a whole /64 block.
  return normalizeIP(ip, 64);
}
