import pg from 'pg'

import { config } from '../../config.js'
import { pinoLogger } from '../logger/pinoLogger.js'

const { Pool } = pg

export const pool = new Pool({
  connectionString: config.databaseUrl,
})

pool.on('error', (err) => {
  pinoLogger.error('Unexpected PostgreSQL pool error', { err })
  process.exit(1)
})

export const connect = async (): Promise<void> => {
  const client = await pool.connect()
  client.release()
}

export const ping = async (): Promise<void> => {
  await pool.query('SELECT 1')
}

export const disconnect = async (): Promise<void> => {
  await pool.end()
}
