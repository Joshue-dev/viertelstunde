import type {
  Attribution,
  BillingPeriod,
  IntervalResult,
  Reconciliation,
  Statement,
  StatementSummary,
} from '@viertelstunde/engine';

export interface Meta {
  display_name: string;
  disclosures: string[];
  market_price_credit: string;
}

export interface Contract {
  contract_id: string;
  reference: string;
  price_zone: string;
  is_synthetic: boolean;
}

export interface StoredStatement extends StatementSummary {
  statement_id: string;
  contract_id: string;
  version: number;
  created_at: string;
}

export interface StatementListItem
  extends Pick<Statement, 'as_of' | 'is_complete' | 'evidence_status' | 'is_synthetic' | 'usage_kwh' | 'total'> {
  statement_id: string;
  version: number;
  period: BillingPeriod;
  created_at: string;
  reconciliation_status: Reconciliation['status'];
}

export interface Change {
  attribution: Attribution;
  explanation: { origin: 'template'; sentences: string[] };
}

/** `code` is stable and `message` is safe to show. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Longer than the server route waits for a sleeping API. */
const TIMEOUT_MS = 85_000;

async function get(path: string, signal: AbortSignal): Promise<unknown> {
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(`/api${path}`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    });
    body = await response.json();
  } catch {
    throw new ApiError('UNREACHABLE', 'The service did not answer. Check your connection and try again.');
  }
  if (!response.ok) {
    const { error } = body as { error?: { code?: string; message?: string } };
    throw new ApiError(
      error?.code ?? 'INTERNAL_ERROR',
      error?.message ?? 'Something went wrong. Please try again later.',
    );
  }
  return body;
}

async function getData<T>(path: string, signal: AbortSignal): Promise<T> {
  return ((await get(path, signal)) as { data: T }).data;
}

const id = encodeURIComponent;

export const api = {
  meta: (signal: AbortSignal) => get('/v1/meta', signal) as Promise<Meta>,
  contracts: (demo: string, signal: AbortSignal) =>
    getData<Contract[]>(`/v1/demos/${id(demo)}/contracts`, signal),
  statements: (demo: string, contractId: string, signal: AbortSignal) =>
    getData<StatementListItem[]>(`/v1/demos/${id(demo)}/contracts/${id(contractId)}/statements`, signal),
  statement: (demo: string, statementId: string, signal: AbortSignal) =>
    getData<StoredStatement>(`/v1/demos/${id(demo)}/statements/${id(statementId)}`, signal),
  intervals: (demo: string, statementId: string, signal: AbortSignal) =>
    getData<IntervalResult[]>(`/v1/demos/${id(demo)}/statements/${id(statementId)}/intervals`, signal),
  change: (demo: string, statementId: string, earlierId: string, signal: AbortSignal) =>
    getData<Change>(
      `/v1/demos/${id(demo)}/statements/${id(statementId)}/change?earlier_statement_id=${id(earlierId)}`,
      signal,
    ),
};
