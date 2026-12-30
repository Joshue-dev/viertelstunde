export type EngineErrorCode =
  | 'INVALID_INPUT'
  | 'INPUT_OUTSIDE_PERIOD'
  | 'CONFLICTING_READINGS'
  | 'CONFLICTING_PRICES'
  | 'MARKET_PRICE_MISSING'
  | 'TARIFF_VERSION_MISSING'
  | 'TARIFF_VERSION_AMBIGUOUS'
  | 'INVOICE_PERIOD_MISMATCH'
  | 'PERIODS_NOT_ORDERED'
  | 'ATTRIBUTION_CHECK_FAILED';

export interface EngineFailure {
  code: EngineErrorCode;
  message: string;
  details: Record<string, string>;
}

export type EngineResult<T> = { ok: true; value: T } | { ok: false; error: EngineFailure };

/** Internal signal. Public functions convert it to an `EngineFailure`. */
export class EngineError extends Error {
  constructor(
    readonly code: EngineErrorCode,
    message: string,
    readonly details: Record<string, string> = {},
  ) {
    super(message);
    this.name = 'EngineError';
  }
}

/** Runs `compute`, turning engine errors into typed results. Bugs still throw. */
export function toResult<T>(compute: () => T): EngineResult<T> {
  try {
    return { ok: true, value: compute() };
  } catch (error) {
    if (error instanceof EngineError) {
      const { code, message, details } = error;
      return { ok: false, error: { code, message, details } };
    }
    throw error;
  }
}
