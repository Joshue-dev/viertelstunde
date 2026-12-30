import { Inject, Injectable } from '@nestjs/common';
import { type Contract, Database, type StoredStatement, type TenantStore } from '@viertelstunde/db';
import {
  type Attribution,
  attributeChange,
  computeStatement,
  type IntervalResult,
} from '@viertelstunde/engine';
import { ApiError } from './errors.js';
import { explainChange } from './explanation-template.js';

export type StatementListItem = Pick<
  StoredStatement,
  | 'statement_id'
  | 'version'
  | 'period'
  | 'as_of'
  | 'created_at'
  | 'is_complete'
  | 'evidence_status'
  | 'is_synthetic'
  | 'usage_kwh'
  | 'total'
> & { reconciliation_status: StoredStatement['reconciliation']['status'] };

export interface ChangeExplanation {
  attribution: Attribution;
  explanation: { origin: 'template'; sentences: string[] };
}

/** Loads stored data and calls the engine. It contains no calculation of its own. */
@Injectable()
export class BillsService {
  constructor(@Inject(Database) private readonly database: Database) {}

  /** The tenant comes from the route mapping on the server, never from the client. */
  async #store(demo: string): Promise<TenantStore> {
    const tenantId = await this.database.resolveDemoTenant(demo);
    if (tenantId === null) {
      throw new ApiError('NOT_FOUND', 'Demo not found.');
    }
    return this.database.forTenant(tenantId);
  }

  async listContracts(demo: string): Promise<Contract[]> {
    return (await this.#store(demo)).listContracts();
  }

  async listStatements(demo: string, contractId: string): Promise<StatementListItem[]> {
    const statements = await (await this.#store(demo)).listStatements(contractId);
    return statements.map((statement) => ({
      statement_id: statement.statement_id,
      version: statement.version,
      period: statement.period,
      as_of: statement.as_of,
      created_at: statement.created_at,
      is_complete: statement.is_complete,
      evidence_status: statement.evidence_status,
      is_synthetic: statement.is_synthetic,
      usage_kwh: statement.usage_kwh,
      total: statement.total,
      reconciliation_status: statement.reconciliation.status,
    }));
  }

  async getStatement(demo: string, statementId: string): Promise<StoredStatement> {
    return (await this.#store(demo)).getStatement(statementId);
  }

  /**
   * Intervals are not stored, so they are recomputed from the append-only inputs. The
   * input hash proves that they belong to this statement.
   */
  async listIntervals(demo: string, statementId: string): Promise<IntervalResult[]> {
    const store = await this.#store(demo);
    const statement = await store.getStatement(statementId);
    const result = computeStatement(
      await store.loadStatementInput({
        contract_id: statement.contract_id,
        period: statement.period,
        as_of: statement.as_of,
        invoice_id: statement.reconciliation.invoice_id,
      }),
    );
    if (!result.ok || result.value.input_hash !== statement.input_hash) {
      throw new ApiError(
        'STATEMENT_NOT_REPRODUCIBLE',
        'The intervals can no longer be matched to this statement, so they are not shown.',
      );
    }
    return result.value.intervals;
  }

  async explainChange(
    demo: string,
    statementId: string,
    earlierStatementId: string,
  ): Promise<ChangeExplanation> {
    const store = await this.#store(demo);
    const [later, earlier] = await Promise.all([
      store.getStatement(statementId),
      store.getStatement(earlierStatementId),
    ]);
    if (later.contract_id !== earlier.contract_id) {
      throw new ApiError('INVALID_INPUT', 'Both statements must belong to the same contract.');
    }
    const result = attributeChange(earlier, later);
    if (!result.ok) {
      if (result.error.code === 'PERIODS_NOT_ORDERED') {
        throw new ApiError('INVALID_INPUT', result.error.message);
      }
      throw new Error(result.error.code);
    }
    return {
      attribution: result.value,
      explanation: { origin: 'template', sentences: explainChange(result.value) },
    };
  }
}
