import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import { readFileSync } from 'node:fs'
import pg from 'pg'
import editorial from '../.cache/tests/lib/editorial/repository.js'
import reading from '../.cache/tests/lib/reading/repository.js'
import database from '../.cache/tests/lib/db.js'

const connection = process.env.EDITORIAL_TEST_DATABASE_URL
const owner = { id: 'fixture-author', role: 'author' }
const reviewer = { id: 'fixture-editor', role: 'editor' }
const other = { id: 'fixture-other', role: 'author' }
const content = () => ({ kind: 'article', title: 'Synthetic publication for workflow testing', summary: 'A synthetic article used only inside a disposable test database.', body: 'This is synthetic editorial content. '.repeat(10), videoUrl: '', thumbnail: '', tags: ['testing'], premium: true })

describe('PostgreSQL editorial and reading integration', { skip: !connection, concurrency: false }, () => {
  let pool
  before(async () => {
    const url = new URL(connection)
    assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), 'Tests require a loopback server')
    assert.match(decodeURIComponent(url.pathname.slice(1)), /^contenthub_test_[a-z0-9_]+$/, 'Tests require a disposable contenthub_test_ database')
    process.env.DATABASE_URL = connection
    process.env.DATABASE_DRIVER = 'postgres'
    pool = new pg.Pool({ connectionString: connection, max: 2 })
    for (const file of ['01-create-tables.sql', '03-payment-tables.sql', '04-add-oauth-columns.sql', '06-editorial-workflow.sql', '07-reading-workspace.sql']) {
      await pool.query(readFileSync(new URL('../scripts/' + file, import.meta.url), 'utf8'))
    }
  })
  beforeEach(async () => {
    await pool.query('TRUNCATE users CASCADE')
    for (const actor of [owner, reviewer, other]) {
      await pool.query('INSERT INTO users(id, email, editorial_role) VALUES ($1, $2, $3)', [actor.id, `${actor.id}@example.invalid`, actor.role])
    }
  })
  after(async () => { await database.closeDatabase(); await pool?.end() })

  async function approved(overrides = {}) {
    let item = await editorial.addItem(owner, { ...content(), ...overrides })
    item = await editorial.changeItem(owner, item.id, { action: 'submit', revision: item.revision })
    return editorial.changeItem(reviewer, item.id, {
      action: 'approve', revision: item.revision, reviewChecks: { accuracy: true, rights: true, accessibility: true },
    })
  }
  async function published(overrides = {}) {
    const item = await approved(overrides)
    return editorial.changeItem(owner, item.id, { action: 'publish', revision: item.revision })
  }

  test('draft isolation, current database role lookup and separate review remain enforced', async () => {
    const item = await editorial.addItem(owner, content())
    assert.equal((await editorial.listItems(other)).length, 0)
    await assert.rejects(editorial.getItem(other, item.id), /tidak ditemukan/)
    await pool.query("UPDATE users SET editorial_role = 'author' WHERE id = $1", [reviewer.id])
    assert.equal((await editorial.loadActor(reviewer.id)).role, 'author')
    await assert.rejects(editorial.loadActor('absent-user'), /Sesi/)
    const submitted = await editorial.changeItem(owner, item.id, { action: 'submit', revision: 1 })
    await assert.rejects(editorial.changeItem({ ...owner, role: 'editor' }, item.id, {
      action: 'approve', revision: submitted.revision, reviewChecks: { accuracy: true, rights: true, accessibility: true },
    }), /tidak tersedia/)
  })

  test('two simultaneous saves produce one accepted revision and one conflict', async () => {
    const item = await editorial.addItem(owner, content())
    const results = await Promise.allSettled(['First saved title', 'Second saved title'].map((title) => editorial.changeItem(owner, item.id, {
      action: 'save', revision: item.revision, content: { ...content(), title },
    })))
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1)
    assert.equal(results.filter((result) => result.status === 'rejected' && result.reason.code === 'conflict').length, 1)
    assert.equal((await editorial.getHistory(owner, item.id)).length, 2)
  })

  test('publication updates the catalog once and keeps published text stable during a new draft', async () => {
    const item = await published()
    const rows = await pool.query('SELECT * FROM articles WHERE source_editorial_id = $1', [item.id])
    assert.equal(rows.rows.length, 1)
    assert.equal(rows.rows[0].content, content().body.trim())
    const history = await editorial.getHistory(owner, item.id)
    assert.equal(history.length, 4)
    assert.equal(history[0].snapshot.reviewerId, reviewer.id)
    let draft = await editorial.changeItem(owner, item.id, { action: 'reopen', revision: item.revision })
    draft = await editorial.changeItem(owner, item.id, { action: 'save', revision: draft.revision, content: { ...content(), title: 'An unpublished revised title' } })
    assert.equal((await pool.query('SELECT title FROM articles WHERE source_editorial_id = $1', [item.id])).rows[0].title, content().title)
    await editorial.changeItem(owner, item.id, { action: 'archive', revision: draft.revision, note: 'Retraction for a test' })
    assert.equal((await pool.query('SELECT publication_status FROM articles WHERE source_editorial_id = $1', [item.id])).rows[0].publication_status, 'archived')
  })

  test('publication failure rolls back the item revision and its audit event', async () => {
    const item = await approved({ title: 'Atomic publication checkpoint' })
    await pool.query("ALTER TABLE articles ADD CONSTRAINT test_block_release CHECK (title <> 'Atomic publication checkpoint')")
    try {
      await assert.rejects(editorial.changeItem(owner, item.id, { action: 'publish', revision: item.revision }))
      const afterFailure = await editorial.getItem(owner, item.id)
      assert.equal(afterFailure.state, 'approved')
      assert.equal(afterFailure.revision, item.revision)
      assert.equal((await editorial.getHistory(owner, item.id)).length, 3)
      assert.equal((await pool.query('SELECT id FROM articles WHERE source_editorial_id = $1', [item.id])).rows.length, 0)
    } finally {
      await pool.query('ALTER TABLE articles DROP CONSTRAINT test_block_release')
    }
  })

  test('due queue requires an editor and publication is idempotent across retries', async () => {
    let item = await approved()
    item = await editorial.changeItem(owner, item.id, { action: 'schedule', revision: item.revision, scheduledAt: new Date(Date.now() + 120_000).toISOString() })
    await assert.rejects(editorial.publishDue(owner), /editor/)
    await pool.query("UPDATE editorial_items SET scheduled_at = NOW() - INTERVAL '1 minute' WHERE id = $1", [item.id])
    assert.equal((await editorial.publishDue(reviewer))[0].published, true)
    assert.equal((await editorial.publishDue(reviewer)).length, 0)
    assert.equal((await pool.query('SELECT id FROM articles WHERE source_editorial_id = $1', [item.id])).rows.length, 1)
  })

  test('video publication and literal search accept safely bound text', async () => {
    const title = "Synthetic 'quotation' % _ article"
    const article = await published({ title })
    assert.equal((await editorial.listItems(owner, { search: "'quotation' % _" }))[0].id, article.id)
    const video = await published({ kind: 'video', body: '', videoUrl: 'https://youtu.be/synthetic' })
    assert.equal((await pool.query('SELECT url FROM videos WHERE source_editorial_id = $1', [video.id])).rows[0].url, 'https://youtu.be/synthetic')
  })

  test('a failed due item does not hide successful publications in the same batch', async () => {
    const items = [await approved({ title: 'Blocked queued publication' }), await approved({ title: 'Successful queued publication' })]
    for (const item of items) {
      await editorial.changeItem(owner, item.id, { action: 'schedule', revision: item.revision, scheduledAt: new Date(Date.now() + 120_000).toISOString() })
    }
    await pool.query("UPDATE editorial_items SET scheduled_at = NOW() - INTERVAL '1 minute'")
    await pool.query("ALTER TABLE articles ADD CONSTRAINT test_block_queue CHECK (title <> 'Blocked queued publication')")
    try {
      const results = await editorial.publishDue(reviewer)
      assert.equal(results.find((row) => row.id === items[0].id).published, false)
      assert.equal(results.find((row) => row.id === items[1].id).published, true)
      assert.equal((await editorial.getItem(owner, items[0].id)).state, 'scheduled')
      assert.equal((await editorial.getItem(owner, items[1].id)).state, 'published')
    } finally {
      await pool.query('ALTER TABLE articles DROP CONSTRAINT test_block_queue')
    }
  })

  test('bookmarks are idempotent, private and protected against stale-note overwrites', async () => {
    const item = await published()
    const input = { kind: 'article', contentId: item.publicId, collectionId: null }
    const bookmark = await reading.addBookmark(owner.id, input)
    await reading.updateReading(owner.id, bookmark.id, { revision: 1, note: 'Synthetic private note', position: 'Part 2', progress: 30, collectionId: null })
    assert.equal((await reading.addBookmark(owner.id, input)).created, false)
    assert.equal((await reading.listReading(owner.id))[0].note, 'Synthetic private note')
    assert.equal((await reading.listReading(other.id)).length, 0)
    await assert.rejects(reading.updateReading(other.id, bookmark.id, { revision: 2, note: 'forbidden', position: '', progress: 0, collectionId: null }), /tidak ditemukan/)
    await assert.rejects(reading.updateReading(owner.id, bookmark.id, { revision: 1, note: 'stale', position: '', progress: 0, collectionId: null }), /berubah/)
    await assert.rejects(reading.removeBookmark(other.id, bookmark.id, 2), /berubah/)
    assert.equal((await reading.listReading(owner.id))[0].progress, 30)
  })

  test('collection ownership, case-insensitive uniqueness and archive semantics preserve notes', async () => {
    const collection = await reading.createCollection(owner.id, { name: 'Operations', description: '', archived: false })
    await assert.rejects(reading.createCollection(owner.id, { name: 'OPERATIONS', description: '', archived: false }), /sudah digunakan/)
    const foreign = await reading.createCollection(other.id, { name: 'Operations', description: '', archived: false })
    const item = await published()
    await assert.rejects(reading.addBookmark(owner.id, { kind: 'article', contentId: item.publicId, collectionId: foreign.id }), /milik Anda/)
    const bookmark = await reading.addBookmark(owner.id, { kind: 'article', contentId: item.publicId, collectionId: collection.id })
    await reading.updateCollection(owner.id, collection.id, { ...collection, revision: 1, archived: true })
    await reading.updateReading(owner.id, bookmark.id, { revision: 1, note: 'Preserved after archiving', position: '', progress: 100, collectionId: collection.id })
    assert.equal((await reading.listReading(owner.id))[0].progress, 100)
    await assert.rejects(reading.updateCollection(other.id, collection.id, { ...collection, revision: 2 }), /tidak tersedia/)
  })

  test('full reading export is not silently truncated by the 500-row screen limit', async () => {
    await pool.query("INSERT INTO articles(title, content) SELECT 'Synthetic item ' || n, 'Synthetic body' FROM generate_series(1, 501) n")
    await pool.query(`
      INSERT INTO reading_entries(id, owner_id, kind, content_id)
      SELECT md5('reading-fixture-' || id)::uuid, $1, 'article', id FROM articles
    `, [owner.id])
    assert.equal((await reading.listReading(owner.id)).length, 500)
    assert.equal((await reading.listReading(owner.id, null, true)).length, 501)
    assert.equal((await reading.listReading(other.id, null, true)).length, 0)
  })
})
