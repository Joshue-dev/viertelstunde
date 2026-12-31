import { randomUUID } from 'node:crypto';
import rateLimit from '@fastify/rate-limit';
import { Logger, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Database } from '@viertelstunde/db';
import { BillsService } from './bills.service.js';
import { DISCLOSURES, DISPLAY_NAME } from './config.js';
import { DemoController, MetaController } from './controllers.js';
import { ApiError, ApiErrorFilter } from './errors.js';
import { clientKey, DEFAULT_REQUESTS_PER_MINUTE } from './rate-limit.js';

@Module({})
class AppModule {}

export interface AppOptions {
  requestsPerMinute?: number;
  /** Shared with the web server, which may then name the visitor behind a request. */
  webProxySecret?: string | undefined;
  /** Header in which the host reports the caller. Set it only if callers cannot forge it. */
  hostAddressHeader?: string | undefined;
}

/** The caller owns the database connection and closes it. */
export async function createApp(
  database: Database,
  { requestsPerMinute = DEFAULT_REQUESTS_PER_MINUTE, webProxySecret, hostAddressHeader }: AppOptions = {},
): Promise<NestFastifyApplication> {
  Logger.overrideLogger(['error', 'warn']);
  const app = await NestFactory.create<NestFastifyApplication>(
    {
      module: AppModule,
      controllers: [MetaController, DemoController],
      providers: [BillsService, { provide: Database, useValue: database }],
    },
    // The ID is always created here, so a client cannot write into the logs.
    // X-Forwarded-For is ignored, because callers can invent parts of it.
    new FastifyAdapter({ genReqId: () => randomUUID(), requestIdHeader: false, trustProxy: false }),
  );
  app.useGlobalFilters(new ApiErrorFilter());
  // Before the routes, because it only covers routes added after it. Counts per instance.
  await app.register(rateLimit, {
    max: requestsPerMinute,
    timeWindow: 60_000,
    keyGenerator: (request) => clientKey(request, webProxySecret, hostAddressHeader),
    allowList: (request) => request.url === '/health',
    errorResponseBuilder: () =>
      new ApiError('RATE_LIMITED', 'Too many requests. Please wait a minute and try again.'),
  });

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle(`${DISPLAY_NAME} API`)
      .setVersion('0.1.0')
      .setDescription(DISCLOSURES.join(' '))
      .build(),
  );
  app.getHttpAdapter().get('/openapi.json', (_request: unknown, reply: { send: (body: unknown) => void }) => {
    reply.send(document);
  });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}
