import pg from 'pg'

const args = process.argv.slice(2)
const option = (flag) => args[args.indexOf(flag) + 1]
const userId = args.includes('--user-id') ? option('--user-id') : ''
const role = args.includes('--role') ? option('--role') : ''
if (!userId || !['author', 'editor'].includes(role)) {
  console.error('Usage: node scripts/editorial-role.mjs --user-id USER_ID --role author|editor [--apply]')
  process.exit(1)
}
const connectionString = process.env.DATABASE_URL
if (!connectionString || !['localhost', '127.0.0.1', '[::1]'].includes(new URL(connectionString).hostname)) {
  console.error('Use a separately configured loopback development database.')
  process.exit(1)
}
const pool = new pg.Pool({ connectionString, max: 1 })
try {
  const current = await pool.query('SELECT id, editorial_role FROM users WHERE id = $1', [userId])
  if (!current.rows.length) throw new Error('User ID not found.')
  console.log(`Current role: ${current.rows[0].editorial_role}; requested role: ${role}.`)
  if (args.includes('--apply')) {
    await pool.query('UPDATE users SET editorial_role = $2, updated_at = NOW() WHERE id = $1', [userId, role])
    console.log('Role updated. Authorization checks read the current database role on each request.')
  } else {
    console.log('Dry run. Supply --apply to update the local role.')
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  await pool.end()
}
