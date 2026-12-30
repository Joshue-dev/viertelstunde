'use client';

import type { Reconciliation } from '@viertelstunde/engine';
import Link from 'next/link';
import type { StatementListItem, StoredStatement } from '@/lib/api';
import { eur, instantLabel, periodLabel, withoutSign } from '@/lib/format';
import { findEarlier, useStatement, useStatements } from '@/lib/queries';
import { BillHeader } from './bill-header';
import { ChangePanel } from './change-panel';
import { EvidenceBar } from './evidence';
import { LinesTable } from './lines-table';
import { Empty, ErrorState, Loading } from './states';
import { buttonVariants } from './ui/button';

const HEADLINE: Record<Reconciliation['status'], string> = {
  reconciled: 'The invoice matches',
  unexplained_difference: 'The invoice does not match',
  incomplete: 'The invoice cannot be fully checked',
  no_invoice: 'There is no invoice to compare',
};

function verdict({ reconciliation, evidence }: StoredStatement): string {
  const shown = reconciliation.difference.display_eur;
  switch (reconciliation.status) {
    case 'reconciled':
      return 'The recomputed total and the invoice agree to within €0.01.';
    case 'unexplained_difference':
      return shown === null
        ? 'The difference is unknown.'
        : `The invoice is ${eur(withoutSign(shown))} ${shown.startsWith('-') ? 'lower' : 'higher'} than the recomputed total. Nothing in the data explains why.`;
    case 'incomplete':
      return `${evidence.missing.interval_count} quarter-hours have no reading. Their cost is unknown, so it is part of the difference shown here.`;
    case 'no_invoice':
      return 'Only the recomputed total is available.';
  }
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-quiet">{label}</dt>
      <dd className="text-2xl font-semibold sm:text-3xl">{value}</dd>
    </div>
  );
}

function Statement({ demo, statement, statements, selected }: {
  demo: string;
  statement: StoredStatement;
  statements: StatementListItem[];
  selected: StatementListItem;
}) {
  const { reconciliation } = statement;
  return (
    <>
      <section className="pt-8" aria-labelledby="result">
        <p className="text-lg">{periodLabel(statement.period)}</p>
        <h1 id="result" className="mt-1 text-4xl leading-tight font-semibold text-balance sm:text-5xl">
          {HEADLINE[reconciliation.status]}
        </h1>
        <p className="mt-3 max-w-2xl text-lg">{verdict(statement)}</p>
        <dl className="mt-8 grid gap-x-12 gap-y-5 border-y border-rule py-6 sm:grid-cols-3">
          <Figure label="Invoice" value={eur(reconciliation.invoice_total.display_eur)} />
          <Figure
            label={statement.is_complete ? 'Recomputed total' : 'Recomputed total, known part only'}
            value={eur(statement.total.display_eur)}
          />
          <Figure
            label="Unexplained difference (invoice − recomputed)"
            value={eur(reconciliation.difference.display_eur)}
          />
        </dl>
      </section>

      <section className="pt-10" aria-labelledby="evidence">
        <h2 id="evidence" className="text-2xl font-semibold">
          What the bill rests on
        </h2>
        <p className="mt-1 mb-4 max-w-prose text-quiet">
          Solid means the reading is final. Hatched means it is not proven yet.
        </p>
        <EvidenceBar evidence={statement.evidence} />
        <Link
          href={`/demos/${encodeURIComponent(demo)}/intervals?statement=${statement.statement_id}`}
          className={buttonVariants({ variant: 'primary', className: 'mt-6' })}
        >
          See every quarter-hour
        </Link>
      </section>

      <section className="pt-12" aria-labelledby="change">
        <h2 id="change" className="text-2xl font-semibold">
          Why the bill changed
        </h2>
        <ChangePanel demo={demo} current={selected} earlier={findEarlier(statements, selected)} />
      </section>

      <section className="pt-12" aria-labelledby="lines">
        <h2 id="lines" className="mb-3 text-2xl font-semibold">
          How the total adds up
        </h2>
        <LinesTable statement={statement} />
        <p className="mt-6 text-sm text-quiet">
          Version {statement.version}, using readings recorded up to {instantLabel(statement.as_of)}. Calculated
          with engine {statement.engine_version}.
        </p>
      </section>
    </>
  );
}

export function StatementScreen({ demo, statementId }: { demo: string; statementId: string | undefined }) {
  const { query, statements, selected } = useStatements(demo, statementId);
  const { data: statement, error, refetch } = useStatement(demo, selected?.statement_id);

  if (query.error !== null) {
    return (
      <ErrorState title="The bills could not be loaded" error={query.error} onRetry={() => void query.refetch()} />
    );
  }
  if (query.data === undefined) return <Loading label="Loading the bills" />;
  if (statements.length === 0) {
    return <Empty title="No bills yet">Nothing has been calculated for this household.</Empty>;
  }
  if (selected === undefined) {
    return <Empty title="Bill not found">This household has no bill with this address.</Empty>;
  }
  return (
    <>
      <BillHeader demo={demo} screen="statement" statements={statements} selected={selected} />
      {error !== null ? (
        <ErrorState title="This bill could not be loaded" error={error} onRetry={() => void refetch()} />
      ) : statement === undefined ? (
        <Loading label="Loading the bill" />
      ) : (
        <Statement demo={demo} statement={statement} statements={statements} selected={selected} />
      )}
    </>
  );
}
