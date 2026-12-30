import { randomUUID } from 'node:crypto';
import { Logger, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Database } from '@viertelstunde/db';
import { BillsService } from './bills.service.js';
import { DISCLOSURES, DISPLAY_NAME } from './config.js';
import { DemoController, MetaController } from './controllers.js';
import { ApiErrorFilter } from './errors.js';

@Module({})
class AppModule {}

/** The caller owns the database connection and closes it. */
export async function createApp(database: Database): Promise<NestFastifyApplication> {
  Logger.overrideLogger(['error', 'warn']);
  const app = await NestFactory.create<NestFastifyApplication>(
    {
      module: AppModule,
      controllers: [MetaController, DemoController],
      providers: [BillsService, { provide: Database, useValue: database }],
    },
    // The ID is always created here, so a client cannot write into the logs.
    new FastifyAdapter({ genReqId: () => randomUUID(), requestIdHeader: false }),
  );
  app.useGlobalFilters(new ApiErrorFilter());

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
