import { readFileSync } from 'node:fs'
import pg from 'pg'

const connectionString = process.env.DATABASE_URL
if (!connectionString || !['localhost', '127.0.0.1', '[::1]'].includes(new URL(connectionString).hostname)) {
  console.error('Configure a disposable loopback PostgreSQL database through DATABASE_URL.')
  process.exit(1)
}
const files = ['01-create-tables.sql', '03-payment-tables.sql', '04-add-oauth-columns.sql', '06-editorial-workflow.sql', '07-reading-workspace.sql']
const pool = new pg.Pool({ connectionString, max: 1 })
try {
  for (const file of files) {
    await pool.query(readFileSync(new URL(file, import.meta.url), 'utf8'))
    console.log(`Applied ${file}`)
  }
  console.log('Schema ready. No default accounts or passwords were created. Register locally and grant editorial access separately.')
} catch (error) {
  console.error(`Local schema setup failed: ${error.message}`)
  process.exitCode = 1
} finally {
  await pool.end()
}
