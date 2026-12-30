export type ImportErrorCode =
  | 'INVALID_JOB'
  | 'PRICE_SOURCE_UNAVAILABLE'
  | 'PRICE_SOURCE_INVALID'
  | 'PRICE_SOURCE_INCOMPLETE';

export class ImportError extends Error {
  constructor(
    readonly code: ImportErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'ImportError';
  }
}
