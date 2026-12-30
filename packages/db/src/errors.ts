import { Prisma } from './generated/prisma/client.js';

export type DataErrorCode =
  | 'TENANT_REQUIRED'
  | 'INVALID_INPUT'
  | 'NOT_FOUND'
  | 'ALREADY_EXISTS'
  | 'READING_CONFLICT'
  | 'PRICE_CONFLICT';

/** Messages are safe to show: they never contain another tenant's data. */
export class DataError extends Error {
  constructor(
    readonly code: DataErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'DataError';
  }
}

export function translateDatabaseError(error: unknown): unknown {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
    ? new DataError('ALREADY_EXISTS', 'A record with this key already exists.')
    : error;
}
