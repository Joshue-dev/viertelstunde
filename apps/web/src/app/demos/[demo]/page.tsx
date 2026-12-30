import { PageTitle } from '@/components/page-title';
import { StatementScreen } from '@/components/statement-screen';

interface Props {
  params: Promise<{ demo: string }>;
  searchParams: Promise<{ statement?: string | string[] }>;
}

export default async function StatementPage({ params, searchParams }: Props) {
  const { demo } = await params;
  const { statement } = await searchParams;
  const statementId = typeof statement === 'string' ? statement : undefined;
  return (
    <>
      <PageTitle demo={demo} statementId={statementId} view="bill" />
      <StatementScreen demo={demo} statementId={statementId} />
    </>
  );
}
