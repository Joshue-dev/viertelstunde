import { timingSafeEqual, createHash } from 'node:crypto';
import { isIP } from 'node:net';
import { normalizeIP } from '@fastify/rate-limit';
import type { FastifyRequest } from 'fastify';

export const PROXY_SECRET_HEADER = 'x-web-proxy-secret';
export const VISITOR_HEADER = 'x-web-visitor-ip';
/** Cloudflare sits in front of every Render service and overwrites this header. */
export const RENDER_ADDRESS_HEADER = 'cf-connecting-ip';

/** One screen needs about six requests. */
export const DEFAULT_REQUESTS_PER_MINUTE = 120;

function isSameSecret(given: string, expected: string): boolean {
  const hash = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(given), hash(expected));
}

/**
 * Who a request counts against. All web visitors arrive from the web server's address,
 * so the web server names the visitor. Only a caller with the shared secret is believed.
 * Other callers count by the address the host reports. Without one they share the
 * address of the connection, so a caller can never escape the limit by inventing one.
 */
export function clientKey(
  request: FastifyRequest,
  proxySecret: string | undefined,
  hostAddressHeader: string | undefined,
): string {
  const secret = request.headers[PROXY_SECRET_HEADER];
  const visitor = request.headers[VISITOR_HEADER];
  const isWebServer =
    proxySecret !== undefined &&
    proxySecret !== '' &&
    typeof secret === 'string' &&
    isSameSecret(secret, proxySecret);
  const reported = hostAddressHeader === undefined ? undefined : request.headers[hostAddressHeader];
  const candidate = isWebServer ? visitor : reported;
  const ip = typeof candidate === 'string' && isIP(candidate) !== 0 ? candidate : request.ip;
  // One IPv6 customer usually holds a whole /64 block.
  return normalizeIP(ip, 64);
}
