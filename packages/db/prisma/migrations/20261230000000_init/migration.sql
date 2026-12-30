-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "reading_status" AS ENUM ('final', 'preliminary');

-- CreateEnum
CREATE TYPE "evidence_status" AS ENUM ('final', 'preliminary', 'missing');

-- CreateEnum
CREATE TYPE "tariff_schedule_kind" AS ENUM ('supplier', 'grid_operator', 'taxes');

-- CreateEnum
CREATE TYPE "charge_category" AS ENUM ('energy', 'fee', 'tax');

-- CreateEnum
CREATE TYPE "tariff_basis" AS ENUM ('usage', 'month', 'year', 'net_amount');

-- CreateEnum
CREATE TYPE "reconciliation_status" AS ENUM ('reconciled', 'unexplained_difference', 'incomplete', 'no_invoice');

-- CreateEnum
CREATE TYPE "explanation_origin" AS ENUM ('template', 'llm');

-- CreateTable
CREATE TABLE "tenant" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tenant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contract" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "price_zone" TEXT NOT NULL,
    "is_synthetic" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tariff_schedule" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "kind" "tariff_schedule_kind" NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tariff_schedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contract_tariff_schedule" (
    "tenant_id" UUID NOT NULL,
    "contract_id" UUID NOT NULL,
    "tariff_schedule_id" UUID NOT NULL,

    CONSTRAINT "contract_tariff_schedule_pkey" PRIMARY KEY ("tenant_id","contract_id","tariff_schedule_id")
);

-- CreateTable
CREATE TABLE "tariff_version" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "tariff_schedule_id" UUID NOT NULL,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "source_url" TEXT NOT NULL,
    "is_synthetic" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tariff_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tariff_component" (
    "tenant_id" UUID NOT NULL,
    "tariff_version_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "category" "charge_category" NOT NULL,
    "basis" "tariff_basis" NOT NULL,
    "ct_per_kwh" DECIMAL(19,10),
    "eur_per_month" DECIMAL(19,10),
    "eur_per_year" DECIMAL(19,10),
    "percent" DECIMAL(19,10),

    CONSTRAINT "tariff_component_pkey" PRIMARY KEY ("tenant_id","tariff_version_id","code")
);

-- CreateTable
CREATE TABLE "meter_reading" (
    "tenant_id" UUID NOT NULL,
    "contract_id" UUID NOT NULL,
    "interval_start" TIMESTAMPTZ(3) NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL,
    "usage_kwh" DECIMAL(19,10) NOT NULL,
    "status" "reading_status" NOT NULL,
    "is_synthetic" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "meter_reading_pkey" PRIMARY KEY ("tenant_id","contract_id","interval_start","recorded_at")
);

-- CreateTable
CREATE TABLE "market_price" (
    "zone" TEXT NOT NULL,
    "interval_start" TIMESTAMPTZ(3) NOT NULL,
    "eur_per_mwh" DECIMAL(19,10) NOT NULL,
    "source_credit" TEXT NOT NULL,
    "is_synthetic" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "market_price_pkey" PRIMARY KEY ("zone","interval_start")
);

-- CreateTable
CREATE TABLE "invoice" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "contract_id" UUID NOT NULL,
    "invoice_number" TEXT NOT NULL,
    "first_day" DATE NOT NULL,
    "last_day" DATE NOT NULL,
    "total_eur" DECIMAL(19,10) NOT NULL,
    "is_synthetic" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "statement" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "contract_id" UUID NOT NULL,
    "invoice_id" UUID,
    "first_day" DATE NOT NULL,
    "last_day" DATE NOT NULL,
    "version" INTEGER NOT NULL,
    "as_of" TIMESTAMPTZ(3) NOT NULL,
    "engine_version" TEXT NOT NULL,
    "input_hash" TEXT NOT NULL,
    "is_complete" BOOLEAN NOT NULL,
    "evidence_status" "evidence_status" NOT NULL,
    "is_synthetic" BOOLEAN NOT NULL,
    "synthetic_inputs" TEXT[],
    "final_interval_count" INTEGER NOT NULL,
    "final_usage_kwh" DECIMAL NOT NULL,
    "final_energy_cost_eur" DECIMAL NOT NULL,
    "preliminary_interval_count" INTEGER NOT NULL,
    "preliminary_usage_kwh" DECIMAL NOT NULL,
    "preliminary_energy_cost_eur" DECIMAL NOT NULL,
    "missing_interval_count" INTEGER NOT NULL,
    "usage_kwh" DECIMAL,
    "average_market_price_eur_per_mwh" DECIMAL NOT NULL,
    "usage_weighted_market_price_eur_per_mwh" DECIMAL,
    "energy_eur" DECIMAL,
    "energy_display_eur" DECIMAL,
    "fees_eur" DECIMAL,
    "fees_display_eur" DECIMAL,
    "taxes_eur" DECIMAL,
    "taxes_display_eur" DECIMAL,
    "total_eur" DECIMAL,
    "total_display_eur" DECIMAL,
    "reconciliation_status" "reconciliation_status" NOT NULL,
    "invoice_total_eur" DECIMAL,
    "invoice_total_display_eur" DECIMAL,
    "difference_eur" DECIMAL,
    "difference_display_eur" DECIMAL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "statement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "statement_line" (
    "tenant_id" UUID NOT NULL,
    "statement_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "category" "charge_category" NOT NULL,
    "tariff_version_id" UUID,
    "source_url" TEXT,
    "first_day" DATE NOT NULL,
    "last_day" DATE NOT NULL,
    "quantity" DECIMAL,
    "quantity_unit" TEXT NOT NULL,
    "rate" DECIMAL,
    "rate_unit" TEXT NOT NULL,
    "amount_eur" DECIMAL,
    "display_eur" DECIMAL,
    "evidence_status" "evidence_status" NOT NULL,
    "final_interval_count" INTEGER,
    "preliminary_interval_count" INTEGER,
    "missing_interval_count" INTEGER,

    CONSTRAINT "statement_line_pkey" PRIMARY KEY ("tenant_id","statement_id","position")
);

-- CreateTable
CREATE TABLE "explanation" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "statement_id" UUID NOT NULL,
    "earlier_statement_id" UUID,
    "origin" "explanation_origin" NOT NULL,
    "facts" JSONB NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "explanation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tenant_slug_key" ON "tenant"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "contract_tenant_id_id_key" ON "contract"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "contract_tenant_id_reference_key" ON "contract"("tenant_id", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "tariff_schedule_tenant_id_id_key" ON "tariff_schedule"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "tariff_schedule_tenant_id_kind_name_key" ON "tariff_schedule"("tenant_id", "kind", "name");

-- CreateIndex
CREATE UNIQUE INDEX "tariff_version_tenant_id_id_key" ON "tariff_version"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "tariff_version_tenant_id_tariff_schedule_id_valid_from_key" ON "tariff_version"("tenant_id", "tariff_schedule_id", "valid_from");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_tenant_id_id_key" ON "invoice"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_tenant_id_contract_id_invoice_number_key" ON "invoice"("tenant_id", "contract_id", "invoice_number");

-- CreateIndex
CREATE UNIQUE INDEX "statement_tenant_id_id_key" ON "statement"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "statement_tenant_id_contract_id_first_day_last_day_version_key" ON "statement"("tenant_id", "contract_id", "first_day", "last_day", "version");

-- CreateIndex
CREATE UNIQUE INDEX "statement_tenant_id_contract_id_first_day_last_day_input_ha_key" ON "statement"("tenant_id", "contract_id", "first_day", "last_day", "input_hash");

-- CreateIndex
CREATE INDEX "explanation_tenant_id_statement_id_idx" ON "explanation"("tenant_id", "statement_id");

-- CreateIndex
CREATE UNIQUE INDEX "explanation_tenant_id_id_key" ON "explanation"("tenant_id", "id");

-- AddForeignKey
ALTER TABLE "contract" ADD CONSTRAINT "contract_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tariff_schedule" ADD CONSTRAINT "tariff_schedule_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_tariff_schedule" ADD CONSTRAINT "contract_tariff_schedule_tenant_id_contract_id_fkey" FOREIGN KEY ("tenant_id", "contract_id") REFERENCES "contract"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_tariff_schedule" ADD CONSTRAINT "contract_tariff_schedule_tenant_id_tariff_schedule_id_fkey" FOREIGN KEY ("tenant_id", "tariff_schedule_id") REFERENCES "tariff_schedule"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tariff_version" ADD CONSTRAINT "tariff_version_tenant_id_tariff_schedule_id_fkey" FOREIGN KEY ("tenant_id", "tariff_schedule_id") REFERENCES "tariff_schedule"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tariff_component" ADD CONSTRAINT "tariff_component_tenant_id_tariff_version_id_fkey" FOREIGN KEY ("tenant_id", "tariff_version_id") REFERENCES "tariff_version"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meter_reading" ADD CONSTRAINT "meter_reading_tenant_id_contract_id_fkey" FOREIGN KEY ("tenant_id", "contract_id") REFERENCES "contract"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_tenant_id_contract_id_fkey" FOREIGN KEY ("tenant_id", "contract_id") REFERENCES "contract"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "statement" ADD CONSTRAINT "statement_tenant_id_contract_id_fkey" FOREIGN KEY ("tenant_id", "contract_id") REFERENCES "contract"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "statement" ADD CONSTRAINT "statement_tenant_id_invoice_id_fkey" FOREIGN KEY ("tenant_id", "invoice_id") REFERENCES "invoice"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "statement_line" ADD CONSTRAINT "statement_line_tenant_id_statement_id_fkey" FOREIGN KEY ("tenant_id", "statement_id") REFERENCES "statement"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "explanation" ADD CONSTRAINT "explanation_tenant_id_statement_id_fkey" FOREIGN KEY ("tenant_id", "statement_id") REFERENCES "statement"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "explanation" ADD CONSTRAINT "explanation_tenant_id_earlier_statement_id_fkey" FOREIGN KEY ("tenant_id", "earlier_statement_id") REFERENCES "statement"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Rules that Prisma cannot express. Everything above is generated.
-- ---------------------------------------------------------------------------

-- Checks

ALTER TABLE "tariff_version" ADD CONSTRAINT "tariff_version_valid_range"
  CHECK ("valid_to" IS NULL OR "valid_to" >= "valid_from");

ALTER TABLE "tariff_component" ADD CONSTRAINT "tariff_component_one_rate" CHECK (
  num_nonnulls("ct_per_kwh", "eur_per_month", "eur_per_year", "percent") = 1
  AND CASE "basis"
    WHEN 'usage' THEN "ct_per_kwh"
    WHEN 'month' THEN "eur_per_month"
    WHEN 'year' THEN "eur_per_year"
    WHEN 'net_amount' THEN "percent"
  END IS NOT NULL
);

ALTER TABLE "tariff_component" ADD CONSTRAINT "tariff_component_category"
  CHECK ("category" = 'tax' OR ("category" = 'fee' AND "basis" <> 'net_amount'));

ALTER TABLE "meter_reading" ADD CONSTRAINT "meter_reading_usage_not_negative"
  CHECK ("usage_kwh" >= 0);

ALTER TABLE "meter_reading" ADD CONSTRAINT "meter_reading_quarter_hour"
  CHECK (mod(extract(epoch FROM "interval_start"), 900) = 0);

ALTER TABLE "market_price" ADD CONSTRAINT "market_price_quarter_hour"
  CHECK (mod(extract(epoch FROM "interval_start"), 900) = 0);

ALTER TABLE "invoice" ADD CONSTRAINT "invoice_period" CHECK ("last_day" >= "first_day");

ALTER TABLE "statement" ADD CONSTRAINT "statement_period" CHECK ("last_day" >= "first_day");

ALTER TABLE "statement" ADD CONSTRAINT "statement_version_positive" CHECK ("version" > 0);

-- Append-only and immutable records. These triggers also bind the table owner.

CREATE FUNCTION reject_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% on % is not allowed: rows are append-only', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END $$;

DO $$
DECLARE name text;
BEGIN
  FOREACH name IN ARRAY ARRAY[
    'meter_reading', 'market_price', 'invoice', 'tariff_version', 'tariff_component',
    'statement', 'statement_line', 'explanation'
  ] LOOP
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON %I
       FOR EACH STATEMENT EXECUTE FUNCTION reject_change()',
      name || '_append_only', name
    );
  END LOOP;
END $$;

-- Adding a line or component later would change a finished parent, so children may
-- only be inserted in the transaction that created the parent.

CREATE FUNCTION require_new_statement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "statement" s
    WHERE s.tenant_id = NEW.tenant_id AND s.id = NEW.statement_id
      AND s.xmin = pg_current_xact_id()::xid
  ) THEN
    RAISE EXCEPTION 'lines cannot be added to an existing statement'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "statement_line_new_statement" BEFORE INSERT ON "statement_line"
  FOR EACH ROW EXECUTE FUNCTION require_new_statement();

CREATE FUNCTION require_new_tariff_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "tariff_version" v
    WHERE v.tenant_id = NEW.tenant_id AND v.id = NEW.tariff_version_id
      AND v.xmin = pg_current_xact_id()::xid
  ) THEN
    RAISE EXCEPTION 'components cannot be added to an existing tariff version'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "tariff_component_new_version" BEFORE INSERT ON "tariff_component"
  FOR EACH ROW EXECUTE FUNCTION require_new_tariff_version();

-- Roles. Neither owns a table or can log in; login users are granted one of them.

DO $$ BEGIN
  CREATE ROLE viertelstunde_app NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE ROLE viertelstunde_price_import NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

GRANT USAGE ON SCHEMA public TO viertelstunde_app, viertelstunde_price_import;

GRANT SELECT ON "tenant", "market_price" TO viertelstunde_app;
GRANT SELECT, INSERT ON
  "contract", "tariff_schedule", "contract_tariff_schedule", "tariff_version",
  "tariff_component", "meter_reading", "invoice", "statement", "statement_line", "explanation"
  TO viertelstunde_app;

GRANT SELECT, INSERT ON "market_price" TO viertelstunde_price_import;

-- Row-level security: a second layer below the tenant-scoped data layer. Without
-- app.tenant_id the comparison is with NULL, so no row is visible or insertable.

CREATE FUNCTION current_tenant_id() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid
$$;

ALTER TABLE "tenant" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "tenant" USING ("id" = current_tenant_id());

DO $$
DECLARE name text;
BEGIN
  FOREACH name IN ARRAY ARRAY[
    'contract', 'tariff_schedule', 'contract_tariff_schedule', 'tariff_version',
    'tariff_component', 'meter_reading', 'invoice', 'statement', 'statement_line', 'explanation'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format(
      'CREATE POLICY "tenant_isolation" ON %I
       USING ("tenant_id" = current_tenant_id()) WITH CHECK ("tenant_id" = current_tenant_id())',
      name
    );
  END LOOP;
END $$;
