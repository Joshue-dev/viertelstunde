import { applyDecorators, Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { ApiDefaultResponse, ApiOkResponse, ApiOperation, ApiParam, ApiQuery } from '@nestjs/swagger';
import { BillsService } from './bills.service.js';
import { DISCLOSURES, DISPLAY_NAME, MARKET_PRICE_CREDIT } from './config.js';
import {
  changeSchema,
  contractListSchema,
  errorSchema,
  intervalListSchema,
  metaSchema,
  type SchemaObject,
  statementListSchema,
  statementSchema,
  withNotices,
} from './openapi-schemas.js';

interface WithNotices<T> {
  data: T;
  disclosures: readonly string[];
  market_price_credit: string;
}

async function attachNotices<T>(data: Promise<T>): Promise<WithNotices<T>> {
  return {
    data: await data,
    disclosures: DISCLOSURES,
    market_price_credit: MARKET_PRICE_CREDIT,
  };
}

function Documented(summary: string, schema: SchemaObject, ...params: string[]) {
  return applyDecorators(
    ApiOperation({ summary }),
    ApiOkResponse({ schema }),
    ApiDefaultResponse({ description: 'Any error', schema: errorSchema }),
    ...params.map((name) =>
      ApiParam({ name, schema: { type: 'string', ...(name === 'demo' ? {} : { format: 'uuid' }) } }),
    ),
  );
}

@Controller()
export class MetaController {
  @Get('health')
  @Documented('Shows that the process is running', {
    type: 'object',
    properties: { status: { type: 'string' } },
    required: ['status'],
  })
  health() {
    return { status: 'ok' };
  }

  @Get('v1/meta')
  @Documented('Display name, disclosures and price credit', metaSchema)
  meta() {
    return {
      display_name: DISPLAY_NAME,
      disclosures: DISCLOSURES,
      market_price_credit: MARKET_PRICE_CREDIT,
    };
  }
}

/** The open demo. Read-only: this controller must contain nothing but GET routes. */
@Controller('v1/demos/:demo')
export class DemoController {
  constructor(@Inject(BillsService) private readonly bills: BillsService) {}

  @Get('contracts')
  @Documented('Contracts in a demo', withNotices(contractListSchema), 'demo')
  listContracts(@Param('demo') demo: string) {
    return attachNotices(this.bills.listContracts(demo));
  }

  @Get('contracts/:contract_id/statements')
  @Documented(
    'Every statement version for a contract',
    withNotices(statementListSchema),
    'demo',
    'contract_id',
  )
  listStatements(@Param('demo') demo: string, @Param('contract_id') contractId: string) {
    return attachNotices(this.bills.listStatements(demo, contractId));
  }

  @Get('statements/:statement_id')
  @Documented(
    'One statement with its lines, evidence and reconciliation',
    withNotices(statementSchema),
    'demo',
    'statement_id',
  )
  getStatement(@Param('demo') demo: string, @Param('statement_id') statementId: string) {
    return attachNotices(this.bills.getStatement(demo, statementId));
  }

  @Get('statements/:statement_id/intervals')
  @Documented(
    'Every quarter-hour behind a statement',
    withNotices(intervalListSchema),
    'demo',
    'statement_id',
  )
  listIntervals(@Param('demo') demo: string, @Param('statement_id') statementId: string) {
    return attachNotices(this.bills.listIntervals(demo, statementId));
  }

  @Get('statements/:statement_id/change')
  @ApiQuery({ name: 'earlier_statement_id', schema: { type: 'string', format: 'uuid' } })
  @Documented(
    'Why the bill changed since an earlier statement',
    withNotices(changeSchema),
    'demo',
    'statement_id',
  )
  explainChange(
    @Param('demo') demo: string,
    @Param('statement_id') statementId: string,
    @Query('earlier_statement_id') earlierStatementId: unknown,
  ) {
    // A repeated query parameter arrives as a list. The data layer rejects the empty ID.
    const earlier = typeof earlierStatementId === 'string' ? earlierStatementId : '';
    return attachNotices(this.bills.explainChange(demo, statementId, earlier));
  }
}
