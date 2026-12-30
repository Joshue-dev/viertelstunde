import { createClient } from './client.js';
import type { PrismaClient } from './generated/prisma/client.js';
import { TenantStore } from './tenant-store.js';

/** Entry point for tenant data. It never exposes the unscoped client. */
export class Database {
  readonly #client: PrismaClient;

  constructor(connectionString: string) {
    this.#client = createClient(connectionString);
  }

  /** Fails when no tenant is given. Pass only a tenant that the server resolved itself. */
  forTenant(tenantId: string | null | undefined): TenantStore {
    return new TenantStore(this.#client, tenantId);
  }

  async close(): Promise<void> {
    await this.#client.$disconnect();
  }
}

export { DataError, type DataErrorCode } from './errors.js';
export { MarketPriceStore } from './price-store.js';
export type { StoredStatement } from './statement-mapping.js';
export type {
  NewContract,
  NewInvoice,
  NewTariffVersion,
  StatementRequest,
  TenantStore,
} from './tenant-store.js';
