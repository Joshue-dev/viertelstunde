import {
  type BillingPeriod,
  billingDayIntervals,
  type Invoice,
  type MeterReading,
  type StatementInput,
  type StatementSummary,
  type TariffComponent,
  type TariffSchedule,
  type TariffVersion,
} from '@viertelstunde/engine';
import { TRANSACTION_OPTIONS } from './client.js';
import { DataError, translateDatabaseError } from './errors.js';
import type { Prisma, PrismaClient, TariffScheduleKind } from './generated/prisma/client.js';
import {
  fromStatementRow,
  type StoredStatement,
  toLineColumns,
  toStatementColumns,
} from './statement-mapping.js';
import { isUuid, plain, previousDay, toDate, toDay, toInstant } from './values.js';

type Transaction = Prisma.TransactionClient;

export interface NewContract {
  reference: string;
  price_zone: string;
  is_synthetic: boolean;
}

export interface Contract extends NewContract {
  contract_id: string;
}

export type NewTariffVersion = Omit<TariffVersion, 'tariff_version_id'>;
export type NewInvoice = Omit<Invoice, 'invoice_id'> & { invoice_number: string };

export interface StatementRequest {
  contract_id: string;
  period: BillingPeriod;
  as_of: string;
  invoice_id: string | null;
}

interface ReadingRow {
  interval_start: Date;
  usage_kwh: string;
  status: MeterReading['status'];
  recorded_at: Date;
  is_synthetic: boolean;
}

function toComponent(row: Prisma.TariffComponentGetPayload<object>): TariffComponent {
  const { code, basis } = row;
  const category = row.category === 'tax' ? 'tax' : 'fee';
  if (basis === 'usage' && row.ct_per_kwh !== null) {
    return { code, category, basis, ct_per_kwh: plain(row.ct_per_kwh) };
  }
  if (basis === 'month' && row.eur_per_month !== null) {
    return { code, category, basis, eur_per_month: plain(row.eur_per_month) };
  }
  if (basis === 'year' && row.eur_per_year !== null) {
    return { code, category, basis, eur_per_year: plain(row.eur_per_year) };
  }
  if (basis === 'net_amount' && row.percent !== null) {
    return { code, category: 'tax', basis, percent: plain(row.percent) };
  }
  throw new Error('Unreachable: the tariff_component_one_rate check was bypassed.');
}

/**
 * The only way to reach tenant data. Every query filters on the tenant, and runs in a
 * transaction that also sets the tenant for row-level security. Records of another
 * tenant are reported as NOT_FOUND.
 */
export class TenantStore {
  readonly #client: PrismaClient;
  readonly tenant_id: string;

  constructor(client: PrismaClient, tenantId: string | null | undefined) {
    if (!isUuid(tenantId)) {
      throw new DataError('TENANT_REQUIRED', 'A tenant is required to access this data.');
    }
    this.#client = client;
    this.tenant_id = tenantId.toLowerCase();
  }

  async #run<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
    try {
      return await this.#client.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.tenant_id', ${this.tenant_id}, true)`;
        return work(tx);
      }, TRANSACTION_OPTIONS);
    } catch (error) {
      throw translateDatabaseError(error);
    }
  }

  async #requireContract(tx: Transaction, contractId: string) {
    const contract = isUuid(contractId)
      ? await tx.contract.findFirst({ where: { tenant_id: this.tenant_id, id: contractId } })
      : null;
    if (contract === null) {
      throw new DataError('NOT_FOUND', 'Contract not found.');
    }
    return contract;
  }

  async #requireSchedule(tx: Transaction, scheduleId: string): Promise<void> {
    const schedule = isUuid(scheduleId)
      ? await tx.tariffSchedule.findFirst({ where: { tenant_id: this.tenant_id, id: scheduleId } })
      : null;
    if (schedule === null) {
      throw new DataError('NOT_FOUND', 'Tariff schedule not found.');
    }
  }

  async createContract(contract: NewContract): Promise<string> {
    return this.#run(async (tx) => {
      const { id } = await tx.contract.create({
        data: {
          tenant_id: this.tenant_id,
          reference: contract.reference,
          price_zone: contract.price_zone,
          is_synthetic: contract.is_synthetic,
        },
      });
      return id;
    });
  }

  async listContracts(): Promise<Contract[]> {
    return this.#run(async (tx) => {
      const rows = await tx.contract.findMany({
        where: { tenant_id: this.tenant_id },
        orderBy: { reference: 'asc' },
      });
      return rows.map(({ id, reference, price_zone, is_synthetic }) => ({
        contract_id: id,
        reference,
        price_zone,
        is_synthetic,
      }));
    });
  }

  async createTariffSchedule(kind: TariffScheduleKind, name: string): Promise<string> {
    return this.#run(async (tx) => {
      const { id } = await tx.tariffSchedule.create({
        data: { tenant_id: this.tenant_id, kind, name },
      });
      return id;
    });
  }

  async addTariffVersion(scheduleId: string, version: NewTariffVersion): Promise<string> {
    return this.#run(async (tx) => {
      await this.#requireSchedule(tx, scheduleId);
      const { id } = await tx.tariffVersion.create({
        data: {
          tenant_id: this.tenant_id,
          tariff_schedule_id: scheduleId,
          valid_from: toDate(version.valid_from),
          valid_to: version.valid_to === null ? null : toDate(version.valid_to),
          source_url: version.source_url,
          is_synthetic: version.is_synthetic,
        },
      });
      await tx.tariffComponent.createMany({
        data: version.components.map((component) => ({
          ...component,
          tenant_id: this.tenant_id,
          tariff_version_id: id,
        })),
      });
      return id;
    });
  }

  async assignTariffSchedule(contractId: string, scheduleId: string): Promise<void> {
    await this.#run(async (tx) => {
      await this.#requireContract(tx, contractId);
      await this.#requireSchedule(tx, scheduleId);
      await tx.contractTariffSchedule.createMany({
        data: [
          { tenant_id: this.tenant_id, contract_id: contractId, tariff_schedule_id: scheduleId },
        ],
        skipDuplicates: true,
      });
    });
  }

  async addInvoice(contractId: string, invoice: NewInvoice): Promise<string> {
    return this.#run(async (tx) => {
      await this.#requireContract(tx, contractId);
      const { id } = await tx.invoice.create({
        data: {
          tenant_id: this.tenant_id,
          contract_id: contractId,
          invoice_number: invoice.invoice_number,
          first_day: toDate(invoice.first_day),
          last_day: toDate(invoice.last_day),
          total_eur: invoice.total_eur,
          is_synthetic: invoice.is_synthetic,
        },
      });
      return id;
    });
  }

  /**
   * Appends readings in any order. Repeats are ignored. A different reading with the
   * same interval and `recorded_at` is a conflict, and then nothing is stored.
   */
  async importReadings(
    contractId: string,
    readings: readonly MeterReading[],
  ): Promise<{ inserted_count: number }> {
    return this.#run(async (tx) => {
      await this.#requireContract(tx, contractId);
      const { count } = await tx.meterReading.createMany({
        data: readings.map((reading) => ({
          tenant_id: this.tenant_id,
          contract_id: contractId,
          interval_start: toInstant(reading.interval_start),
          recorded_at: toInstant(reading.recorded_at),
          usage_kwh: reading.usage_kwh,
          status: reading.status,
          is_synthetic: reading.is_synthetic,
        })),
        skipDuplicates: true,
      });
      if (count < readings.length) {
        await this.#rejectConflicts(tx, contractId, readings);
      }
      return { inserted_count: count };
    });
  }

  async #rejectConflicts(
    tx: Transaction,
    contractId: string,
    readings: readonly MeterReading[],
  ): Promise<void> {
    const conflicts = await tx.$queryRaw<unknown[]>`
      SELECT 1
      FROM unnest(
        ${readings.map((row) => row.interval_start)}::text[],
        ${readings.map((row) => row.recorded_at)}::text[],
        ${readings.map((row) => row.usage_kwh)}::text[],
        ${readings.map((row) => row.status)}::text[],
        ${readings.map((row) => String(row.is_synthetic))}::text[]
      ) AS incoming (interval_start, recorded_at, usage_kwh, status, is_synthetic)
      JOIN meter_reading stored
        ON stored.tenant_id = ${this.tenant_id}::uuid
        AND stored.contract_id = ${contractId}::uuid
        AND stored.interval_start = incoming.interval_start::timestamptz(3)
        AND stored.recorded_at = incoming.recorded_at::timestamptz(3)
      WHERE stored.usage_kwh <> incoming.usage_kwh::numeric
        OR stored.status::text <> incoming.status
        OR stored.is_synthetic <> incoming.is_synthetic::boolean
      LIMIT 1`;
    if (conflicts.length > 0) {
      throw new DataError(
        'READING_CONFLICT',
        'A different reading was already recorded for this interval at the same time.',
      );
    }
  }

  /** Loads everything the engine needs to recompute one bill as of a point in time. */
  async loadStatementInput(request: StatementRequest): Promise<StatementInput> {
    const { contract_id, period, as_of, invoice_id } = request;
    if (toDate(period.last_day) < toDate(period.first_day)) {
      throw new DataError('INVALID_INPUT', 'The period ends before it starts.');
    }
    const from = billingDayIntervals(period.first_day)[0];
    const to = billingDayIntervals(period.last_day).at(-1);
    if (from === undefined || to === undefined) {
      throw new Error('Unreachable: every day has intervals.');
    }

    return this.#run(async (tx) => {
      const contract = await this.#requireContract(tx, contract_id);
      const readings = await tx.$queryRaw<ReadingRow[]>`
        SELECT DISTINCT ON (interval_start)
          interval_start, usage_kwh::text AS usage_kwh, status::text AS status,
          recorded_at, is_synthetic
        FROM meter_reading
        WHERE tenant_id = ${this.tenant_id}::uuid
          AND contract_id = ${contract_id}::uuid
          AND interval_start BETWEEN ${from}::timestamptz AND ${to}::timestamptz
          AND recorded_at <= ${toInstant(as_of).toISOString()}::timestamptz
        ORDER BY interval_start, recorded_at DESC`;
      const prices = await tx.marketPrice.findMany({
        where: { zone: contract.price_zone, interval_start: { gte: from, lte: to } },
        orderBy: { interval_start: 'asc' },
      });
      return {
        period,
        as_of,
        readings: readings.map((row) => ({
          ...row,
          interval_start: row.interval_start.toISOString(),
          recorded_at: row.recorded_at.toISOString(),
        })),
        market_prices: prices.map((row) => ({
          interval_start: row.interval_start.toISOString(),
          eur_per_mwh: plain(row.eur_per_mwh),
          is_synthetic: row.is_synthetic,
        })),
        tariff_schedules: await this.#loadTariffs(tx, contract_id),
        invoice: invoice_id === null ? null : await this.#loadInvoice(tx, contract_id, invoice_id),
      };
    });
  }

  async #loadTariffs(tx: Transaction, contractId: string): Promise<TariffSchedule[]> {
    const schedules = await tx.tariffSchedule.findMany({
      where: {
        tenant_id: this.tenant_id,
        contracts: { some: { tenant_id: this.tenant_id, contract_id: contractId } },
      },
      include: { versions: { orderBy: { valid_from: 'asc' }, include: { components: true } } },
    });
    return schedules.map((schedule) => ({
      schedule_id: schedule.id,
      versions: schedule.versions.map((version, index) => {
        // Versions are never edited, so a successor ends an open version implicitly.
        const next = schedule.versions[index + 1];
        const ends = [
          ...(version.valid_to === null ? [] : [toDay(version.valid_to)]),
          ...(next === undefined ? [] : [previousDay(toDay(next.valid_from))]),
        ].sort();
        return {
          tariff_version_id: version.id,
          valid_from: toDay(version.valid_from),
          valid_to: ends[0] ?? null,
          source_url: version.source_url,
          is_synthetic: version.is_synthetic,
          components: version.components.map(toComponent),
        };
      }),
    }));
  }

  async #loadInvoice(tx: Transaction, contractId: string, invoiceId: string): Promise<Invoice> {
    const invoice = isUuid(invoiceId)
      ? await tx.invoice.findFirst({
          where: { tenant_id: this.tenant_id, contract_id: contractId, id: invoiceId },
        })
      : null;
    if (invoice === null) {
      throw new DataError('NOT_FOUND', 'Invoice not found.');
    }
    return {
      invoice_id: invoice.id,
      first_day: toDay(invoice.first_day),
      last_day: toDay(invoice.last_day),
      total_eur: plain(invoice.total_eur),
      is_synthetic: invoice.is_synthetic,
    };
  }

  /**
   * Stores a statement and its lines together as the next version for its period. The
   * same inputs return the version that already exists.
   */
  async saveStatement(contractId: string, statement: StatementSummary): Promise<StoredStatement> {
    return this.#run(async (tx) => {
      await this.#requireContract(tx, contractId);
      const { invoice_id } = statement.reconciliation;
      if (invoice_id !== null) {
        await this.#loadInvoice(tx, contractId, invoice_id);
      }
      const { first_day, last_day } = statement.period;
      const key = ['statement', this.tenant_id, contractId, first_day, last_day].join(':');
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;

      const samePeriod = {
        tenant_id: this.tenant_id,
        contract_id: contractId,
        first_day: toDate(first_day),
        last_day: toDate(last_day),
      };
      const existing = await tx.statement.findFirst({
        where: { ...samePeriod, input_hash: statement.input_hash },
        include: { lines: true },
      });
      if (existing !== null) {
        return fromStatementRow(existing);
      }
      const latest = await tx.statement.aggregate({ where: samePeriod, _max: { version: true } });
      const { id } = await tx.statement.create({
        data: {
          ...toStatementColumns(statement),
          tenant_id: this.tenant_id,
          contract_id: contractId,
          invoice_id,
          version: (latest._max.version ?? 0) + 1,
        },
      });
      await tx.statementLine.createMany({
        data: toLineColumns(statement).map((line) => ({
          ...line,
          tenant_id: this.tenant_id,
          statement_id: id,
        })),
      });
      return this.#requireStatement(tx, id);
    });
  }

  async #requireStatement(tx: Transaction, statementId: string): Promise<StoredStatement> {
    const row = isUuid(statementId)
      ? await tx.statement.findFirst({
          where: { tenant_id: this.tenant_id, id: statementId },
          include: { lines: true },
        })
      : null;
    if (row === null) {
      throw new DataError('NOT_FOUND', 'Statement not found.');
    }
    return fromStatementRow(row);
  }

  async getStatement(statementId: string): Promise<StoredStatement> {
    return this.#run((tx) => this.#requireStatement(tx, statementId));
  }

  /** Every version for one contract, by period and then version. */
  async listStatements(contractId: string): Promise<StoredStatement[]> {
    return this.#run(async (tx) => {
      await this.#requireContract(tx, contractId);
      const rows = await tx.statement.findMany({
        where: { tenant_id: this.tenant_id, contract_id: contractId },
        include: { lines: true },
        orderBy: [{ first_day: 'asc' }, { last_day: 'asc' }, { version: 'asc' }],
      });
      return rows.map(fromStatementRow);
    });
  }
}
