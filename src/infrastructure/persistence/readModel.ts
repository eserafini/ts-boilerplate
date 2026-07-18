import type { QueryResultRow } from 'pg'

/**
 * Narrow read-model port satisfied by a `pg.Pool` (or `PoolClient`). Repositories
 * and projections depend on this instead of the concrete pool so they stay
 * testable with an in-memory fake.
 */
export interface ReadModelDb {
  query<R extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: readonly unknown[],
  ): Promise<{ rows: R[] }>
}
