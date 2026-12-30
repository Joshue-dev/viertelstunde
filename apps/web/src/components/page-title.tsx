'use client';

import { demoName } from '@/lib/demos';
import { periodLabel } from '@/lib/format';
import { useMeta, useStatements } from '@/lib/queries';

interface Props {
  demo: string;
  statementId: string | undefined;
  view: 'bill' | 'quarter-hours';
}

/** Rendered, not set in an effect: Next.js would overwrite that on navigation. */
export function PageTitle({ demo, statementId, view }: Props) {
  const { selected } = useStatements(demo, statementId);
  const { data: meta } = useMeta();
  const name = selected === undefined ? view : `${periodLabel(selected.period)} ${view}`;
  const page = `${name.charAt(0).toUpperCase()}${name.slice(1)}, ${demoName(demo)}`;
  return <title>{meta === undefined ? page : `${page} | ${meta.display_name}`}</title>;
}
