import { PageTitle } from '@/components/page-title';
import { IntervalScreen } from '@/components/interval-screen';

interface Props {
  params: Promise<{ demo: string }>;
  searchParams: Promise<{ statement?: string | string[]; day?: string | string[] }>;
}

export default async function IntervalPage({ params, searchParams }: Props) {
  const { demo } = await params;
  const { statement, day } = await searchParams;
  const statementId = typeof statement === 'string' ? statement : undefined;
  return (
    <>
      <PageTitle demo={demo} statementId={statementId} view="quarter-hours" />
      <IntervalScreen demo={demo} statementId={statementId} day={typeof day === 'string' ? day : undefined} />
    </>
  );
}
