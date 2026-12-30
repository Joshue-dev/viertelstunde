import type { Database, TenantAdmin, TenantStore } from '@viertelstunde/db';
import {
  computeStatement,
  type Statement,
  type StatementInput,
  type TariffSchedule,
} from '@viertelstunde/engine';
import { syntheticReadings } from './readings.js';
import { AS_OF, type DemoMonth, type Scenario } from './scenarios.js';
import { CONCESSION_FEE_CODE, LEVIES_AND_TAXES, SYNTHETIC_SUPPLIER } from './tariffs.js';

function compute(input: StatementInput): Statement {
  const result = computeStatement(input);
  if (!result.ok) {
    throw new Error(`${result.error.code}: ${JSON.stringify(result.error.details)}`);
  }
  return result.value;
}

function withConcessionFee(schedules: TariffSchedule[], ct_per_kwh: string): TariffSchedule[] {
  return schedules.map((schedule) => ({
    ...schedule,
    versions: schedule.versions.map((version) => ({
      ...version,
      components: version.components.map((component) =>
        component.code === CONCESSION_FEE_CODE && component.basis === 'usage'
          ? { ...component, ct_per_kwh }
          : component,
      ),
    })),
  }));
}

async function seedMonth(
  store: TenantStore,
  contract_id: string,
  scenario: Scenario,
  month: DemoMonth,
): Promise<void> {
  const { period } = month;
  const complete = syntheticReadings(period, { ...month, seed: scenario.slug });
  await store.importReadings(contract_id, month.observe(complete));
  const input = await store.loadStatementInput({ contract_id, period, as_of: AS_OF, invoice_id: null });

  // The synthetic supplier bills from complete readings, as the engine would price them.
  const billed = compute({
    ...input,
    readings: complete,
    tariff_schedules:
      scenario.billed_concession_ct_per_kwh === null
        ? input.tariff_schedules
        : withConcessionFee(input.tariff_schedules, scenario.billed_concession_ct_per_kwh),
  });
  if (billed.total.display_eur === null) {
    throw new Error('The synthetic invoice has no total.');
  }
  const invoice_id = await store.addInvoice(contract_id, {
    invoice_number: `SYN-${period.first_day.slice(0, 7)}`,
    ...period,
    total_eur: billed.total.display_eur,
    is_synthetic: true,
  });
  await store.saveStatement(
    contract_id,
    compute(await store.loadStatementInput({ contract_id, period, as_of: AS_OF, invoice_id })),
  );
}

/**
 * Creates one demo tenant with its tariffs, readings, invoices and statements. It is
 * published last, so a failed run leaves nothing that a demo route can reach.
 */
export async function seedScenario(
  admin: TenantAdmin,
  database: Database,
  scenario: Scenario,
  priceZone: string,
): Promise<'created' | 'exists'> {
  if ((await database.resolveDemoTenant(scenario.slug)) !== null) {
    return 'exists';
  }
  const tenantId = await admin.createUnpublished(scenario.name);
  const store = database.forTenant(tenantId);
  const contract_id = await store.createContract({
    reference: scenario.contract_reference,
    price_zone: priceZone,
    is_synthetic: true,
  });
  for (const { kind, name, version } of [...scenario.grid, ...LEVIES_AND_TAXES, SYNTHETIC_SUPPLIER]) {
    const schedule_id = await store.createTariffSchedule(kind, name);
    await store.addTariffVersion(schedule_id, version);
    await store.assignTariffSchedule(contract_id, schedule_id);
  }
  for (const month of scenario.months) {
    await seedMonth(store, contract_id, scenario, month);
  }
  await admin.publishDemo(tenantId, scenario.slug);
  return 'created';
}
