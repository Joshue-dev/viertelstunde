import { useQuery } from '@tanstack/react-query';
import { api, type StatementListItem } from './api';

export function useMeta() {
  return useQuery({ queryKey: ['meta'], queryFn: ({ signal }) => api.meta(signal), staleTime: Infinity });
}

/** The latest version of each period, oldest period first. */
export function latestVersions(statements: readonly StatementListItem[]): StatementListItem[] {
  const byPeriod = new Map<string, StatementListItem>();
  for (const item of statements) {
    const key = `${item.period.first_day}/${item.period.last_day}`;
    const known = byPeriod.get(key);
    if (known === undefined || item.version > known.version) byPeriod.set(key, item);
  }
  return [...byPeriod.values()].sort((a, b) => a.period.first_day.localeCompare(b.period.first_day));
}

/** The most recent period that ended before this one started. */
export function findEarlier(
  statements: readonly StatementListItem[],
  current: StatementListItem,
): StatementListItem | undefined {
  return latestVersions(statements)
    .filter(({ period }) => period.last_day < current.period.first_day)
    .at(-1);
}

/** Loads the demo's contract and statements, and resolves which one is selected. */
export function useStatements(demo: string, selectedId: string | undefined) {
  const query = useQuery({
    queryKey: ['statements', demo],
    queryFn: async ({ signal }) => {
      const [contract] = await api.contracts(demo, signal);
      if (contract === undefined) return { contract: null, statements: [] };
      return { contract, statements: await api.statements(demo, contract.contract_id, signal) };
    },
  });
  const statements = query.data?.statements ?? [];
  const selected =
    selectedId === undefined
      ? latestVersions(statements).at(-1)
      : statements.find(({ statement_id }) => statement_id === selectedId);
  return { query, statements, selected };
}

export function useStatement(demo: string, statementId: string | undefined) {
  return useQuery({
    queryKey: ['statement', demo, statementId],
    queryFn: ({ signal }) => api.statement(demo, statementId ?? '', signal),
    enabled: statementId !== undefined,
  });
}

export function useIntervals(demo: string, statementId: string | undefined) {
  return useQuery({
    queryKey: ['intervals', demo, statementId],
    queryFn: ({ signal }) => api.intervals(demo, statementId ?? '', signal),
    enabled: statementId !== undefined,
  });
}

export function useChange(demo: string, statementId: string, earlierId: string | undefined) {
  return useQuery({
    queryKey: ['change', demo, statementId, earlierId],
    queryFn: ({ signal }) => api.change(demo, statementId, earlierId ?? '', signal),
    enabled: earlierId !== undefined,
  });
}
