import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Database } from '@viertelstunde/db';
import { afterEach, describe, expect, it } from 'vitest';
import { type AppOptions, createApp } from '../src/app.js';
import { reportError, startMonitoring, stopMonitoring } from '../src/monitoring.js';

const closers: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

async function start(options: AppOptions): Promise<NestFastifyApplication> {
  const database = new Database('postgresql://nobody:secret@127.0.0.1:1/none');
  const app = await createApp(database, options);
  app.useLogger(false);
  closers.push(() => app.close(), () => database.close());
  return app;
}

const call = async (app: NestFastifyApplication, headers: Record<string, string> = {}, url = '/v1/meta') =>
  app.inject({ method: 'GET', url, headers });

describe('rate limit', () => {
  it('answers with a stable code once the limit is used up', async () => {
    const app = await start({ requestsPerMinute: 2 });
    expect((await call(app)).statusCode).toBe(200);
    expect((await call(app)).statusCode).toBe(200);
    const blocked = await call(app);
    expect(blocked.statusCode).toBe(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(blocked.json()).toMatchObject({ error: { code: 'RATE_LIMITED' } });
    expect((await call(app, {}, '/openapi.json')).statusCode).toBe(429);
    expect((await call(app, {}, '/health')).statusCode).toBe(200);
  });

  it('counts the address that the host reports, not one the caller invented', async () => {
    const app = await start({ requestsPerMinute: 1, hostAddressHeader: 'cf-connecting-ip' });
    const visit = async (reported: string, invented: string) =>
      (await call(app, { 'cf-connecting-ip': reported, 'x-forwarded-for': invented })).statusCode;
    expect(await visit('9.9.9.9', '1.1.1.1')).toBe(200);
    expect(await visit('9.9.9.9', '2.2.2.2')).toBe(429);
    expect(await visit('8.8.8.8', '1.1.1.1')).toBe(200);
  });

  it('believes no address header when the host reports none', async () => {
    const app = await start({ requestsPerMinute: 1 });
    const visit = async (ip: string) =>
      (await call(app, { 'cf-connecting-ip': ip, 'x-forwarded-for': ip })).statusCode;
    expect(await visit('1.1.1.1')).toBe(200);
    expect(await visit('2.2.2.2')).toBe(429);
  });

  it('counts web visitors apart, but only with the shared secret', async () => {
    const app = await start({ requestsPerMinute: 1, webProxySecret: 'right' });
    const visit = async (ip: string, secret: string) =>
      (await call(app, { 'x-web-visitor-ip': ip, 'x-web-proxy-secret': secret })).statusCode;
    expect(await visit('1.1.1.1', 'right')).toBe(200);
    expect(await visit('2.2.2.2', 'right')).toBe(200);
    expect(await visit('1.1.1.1', 'right')).toBe(429);
    expect(await visit('3.3.3.3', 'wrong')).toBe(200);
    expect(await visit('4.4.4.4', 'wrong')).toBe(429);
    expect(await visit('not an address', 'right')).toBe(429);
  });

  it('believes no visitor address when no secret is set', async () => {
    const app = await start({ requestsPerMinute: 1, webProxySecret: '' });
    const headers = { 'x-web-visitor-ip': '1.1.1.1', 'x-web-proxy-secret': '' };
    expect((await call(app, headers)).statusCode).toBe(200);
    expect((await call(app, { ...headers, 'x-web-visitor-ip': '2.2.2.2' })).statusCode).toBe(429);
  });
});

describe('monitoring', () => {
  it('reports the error type and context, and withholds everything else', async () => {
    const bodies: string[] = [];
    const server = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk: Buffer) => (body += chunk.toString()));
      request.on('end', () => {
        bodies.push(body);
        response.end('{}');
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    closers.push(async () => new Promise((resolve) => server.close(resolve)));
    startMonitoring(`http://key@127.0.0.1:${(server.address() as AddressInfo).port}/1`, 'development');

    reportError(new TypeError('row value 42.17', { cause: new Error('inner row value 42.17') }), {
      request_id: 'r-1',
      route: '/direct',
      demo: 'none',
    });
    // Lines of a message must not pass as stack frames, not even when they look like one.
    reportError(new Error('Failed\nreading at `42.17`\n    at private (C:/private.js:1:1)\nend 42.17'), {
      request_id: 'r-2',
      route: '/direct',
      demo: 'none',
    });
    const app = await start({});
    const response = await call(
      app,
      { cookie: 'session=private', 'x-forwarded-for': '9.9.9.9', authorization: 'private' },
      '/v1/demos/berlin/contracts?q=private',
    );
    expect(response.statusCode).toBe(500);
    await stopMonitoring();

    const sent = bodies.join('\n');
    expect(sent).toContain('"type":"TypeError"');
    expect(sent).toContain('"route":"/v1/demos/:demo/contracts"');
    expect(sent).toContain('"demo":"berlin"');
    expect(sent).toContain('Withheld');
    expect(sent).toContain('operations.test');
    expect(sent).toContain('"environment":"development"');
    expect(sent).not.toMatch(/42\.17|private|9\.9\.9\.9|nobody|secret/);
  });
});
