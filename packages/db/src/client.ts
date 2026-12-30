import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';

/** Internal: the unscoped client must not leave this package. */
export function createClient(connectionString: string): PrismaClient {
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString, connectionTimeoutMillis: 10_000 }),
  });
}

export const TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 30_000 };
