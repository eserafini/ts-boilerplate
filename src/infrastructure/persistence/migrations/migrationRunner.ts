import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { Pool } from 'pg'

import type { Logger } from '../../../domain/shared/index.js'

const MIGRATIONS_TABLE = 'migrations'

const createMigrationsTable = async (pool: Pool): Promise<void> => {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (
      id        SERIAL      PRIMARY KEY,
      name      TEXT        NOT NULL UNIQUE,
      run_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `)
}

const getExecutedMigrations = async (pool: Pool): Promise<Set<string>> => {
  const result = await pool.query<{ name: string }>(
    `SELECT name FROM ${MIGRATIONS_TABLE} ORDER BY id ASC`,
  )
  return new Set(result.rows.map((row) => row.name))
}

const runMigration = async (
  pool: Pool,
  name: string,
  sql: string,
): Promise<void> => {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query(sql)
    await client.query(`INSERT INTO ${MIGRATIONS_TABLE} (name) VALUES ($1)`, [
      name,
    ])
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

export const runMigrations = async (
  pool: Pool,
  migrationsDir: string,
  logger: Logger,
): Promise<void> => {
  await createMigrationsTable(pool)

  const executed = await getExecutedMigrations(pool)

  const files = (await readdir(migrationsDir))
    .filter((f) => f.endsWith('.sql'))
    .sort()

  for (const file of files) {
    if (executed.has(file)) {
      continue
    }
    const sql = await readFile(join(migrationsDir, file), 'utf-8')
    await runMigration(pool, file, sql)
    logger.info('Migration applied', { file })
  }
}
