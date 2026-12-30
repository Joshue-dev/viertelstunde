import { randomUUID } from 'node:crypto';
import { createClient } from './client.js';
import { translateDatabaseError } from './errors.js';
import type { PrismaClient } from './generated/prisma/client.js';

/** Creates tenants. Needs the table owner's login, which the running app never has. */
export class TenantAdmin {
  readonly #client: PrismaClient;

  constructor(connectionString: string) {
    this.#client = createClient(connectionString);
  }

  /** Creates a tenant that no demo route can reach until `publishDemo` is called. */
  async createUnpublished(name: string): Promise<string> {
    const { id } = await this.#client.tenant.create({
      data: { slug: `unpublished-${randomUUID()}`, name },
    });
    return id;
  }

  async publishDemo(tenantId: string, slug: string): Promise<void> {
    try {
      await this.#client.tenant.update({ where: { id: tenantId }, data: { slug, is_demo: true } });
    } catch (error) {
      throw translateDatabaseError(error);
    }
  }

  async close(): Promise<void> {
    await this.#client.$disconnect();
  }
}
