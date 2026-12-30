import type { MarketPrice } from '@viertelstunde/engine';
import { createClient, TRANSACTION_OPTIONS } from './client.js';
import { DataError } from './errors.js';
import type { PrismaClient } from './generated/prisma/client.js';
import { toInstant } from './values.js';

/**
 * Writes the shared market-price table. Only the price import job may use it, with a
 * database user that can reach no other table.
 */
export class MarketPriceStore {
  readonly #client: PrismaClient;

  constructor(connectionString: string) {
    this.#client = createClient(connectionString);
  }

  /** Repeats are ignored. A changed price is a conflict, and then nothing is stored. */
  async importPrices(
    zone: string,
    sourceCredit: string,
    prices: readonly MarketPrice[],
  ): Promise<{ inserted_count: number }> {
    const rows = prices.map((price) => ({
      zone,
      interval_start: toInstant(price.interval_start),
      eur_per_mwh: price.eur_per_mwh,
      source_credit: sourceCredit,
      is_synthetic: price.is_synthetic,
    }));
    return this.#client.$transaction(async (tx) => {
      const { count } = await tx.marketPrice.createMany({ data: rows, skipDuplicates: true });
      if (count < rows.length) {
        const stored = await tx.marketPrice.findMany({
          where: { zone, interval_start: { in: rows.map((row) => row.interval_start) } },
        });
        const byStart = new Map(stored.map((row) => [row.interval_start.getTime(), row]));
        for (const row of rows) {
          const match = byStart.get(row.interval_start.getTime());
          if (
            match?.eur_per_mwh.equals(row.eur_per_mwh) !== true ||
            match.is_synthetic !== row.is_synthetic
          ) {
            throw new DataError(
              'PRICE_CONFLICT',
              `A different market price is already stored for ${row.interval_start.toISOString()}.`,
            );
          }
        }
      }
      return { inserted_count: count };
    }, TRANSACTION_OPTIONS);
  }

  async countPrices(zone: string, intervalStarts: readonly string[]): Promise<number> {
    return this.#client.marketPrice.count({
      where: { zone, interval_start: { in: intervalStarts.map(toInstant) } },
    });
  }

  async close(): Promise<void> {
    await this.#client.$disconnect();
  }
}
