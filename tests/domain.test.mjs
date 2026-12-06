import assert from 'node:assert/strict'
import test from 'node:test'
import domain from '../.cache/tests/lib/editorial/domain.js'
import reading from '../.cache/tests/lib/reading/domain.js'
import origin from '../.cache/tests/lib/editorial/origin.js'

const { parseDraft, parseCommand, createDraft, applyCommand, EditorialError, readiness, editorialCsv, compareSnapshots, editorialSummary } = domain
const owner = { id: 'synthetic-author', role: 'author' }
const editor = { id: 'synthetic-editor', role: 'editor' }
const now = new Date('2026-01-10T12:00:00.000Z')
const content = () => ({ kind: 'article', title: 'Preparing a careful editorial review', summary: 'A synthetic article used to verify the editorial workflow.', body: 'Synthetic review content. '.repeat(12), videoUrl: '', thumbnail: '/illustrations/article.svg', tags: ['operations'], premium: true })
const draft = () => createDraft(owner, parseDraft(content()), '11111111-1111-4111-8111-111111111111', now)
const command = (item, action, extra = {}) => parseCommand({ action, revision: item.revision, note: '', ...extra })
const approved = () => {
  const submitted = applyCommand(owner, draft(), command(draft(), 'submit'), now)
  return applyCommand(editor, submitted, command(submitted, 'approve', { reviewChecks: { accuracy: true, rights: true, accessibility: true } }), now)
}

test('draft normalization keeps useful tags without accepting unknown security fields', () => {
  const parsed = parseDraft({ ...content(), tags: [' Operations ', 'operations', 'planning'], ownerId: 'other', state: 'published' })
  assert.deepEqual(parsed.tags, ['operations', 'planning'])
  assert.equal('ownerId' in parsed, false)
  assert.equal('state' in parsed, false)
})

test('draft validation rejects nonboolean premium, unsafe assets, control characters and invalid video hosts', () => {
  for (const override of [{ premium: 'true' }, { thumbnail: '//remote.invalid/pixel.png' }, { thumbnail: '/../../private.png' }, { title: 'bad\u0000title' }, { videoUrl: 'javascript:alert(1)' }, { kind: 'video', videoUrl: 'https://private.invalid/video' }]) {
    assert.throws(() => parseDraft({ ...content(), ...override }), EditorialError)
  }
  assert.equal(parseDraft({ ...content(), kind: 'video', videoUrl: 'https://www.youtube.com/watch?v=synthetic' }).kind, 'video')
})

test('a short draft can be saved but cannot enter the review queue', () => {
  const item = createDraft(owner, parseDraft({ ...content(), body: '', summary: '', tags: [] }), draft().id, now)
  assert.equal(readiness(item).length, 3)
  assert.throws(() => applyCommand(owner, item, command(item, 'submit'), now), /belum siap/)
})

test('cross-owner actions disclose no draft and editors cannot approve their own work', () => {
  assert.throws(() => applyCommand({ id: 'other', role: 'author' }, draft(), command(draft(), 'archive', { note: 'not allowed' }), now), /tidak ditemukan/)
  const item = applyCommand(owner, draft(), command(draft(), 'submit'), now)
  assert.throws(() => applyCommand({ ...owner, role: 'editor' }, item, command(item, 'approve', { reviewChecks: { accuracy: true, rights: true, accessibility: true } }), now), /tidak tersedia/)
})

test('approval requires completed checks and records the reviewer', () => {
  const item = applyCommand(owner, draft(), command(draft(), 'submit'), now)
  assert.throws(() => applyCommand(editor, item, command(item, 'approve', { reviewChecks: { accuracy: true, rights: false, accessibility: true } }), now), /pemeriksaan/)
  const result = approved()
  assert.equal(result.reviewerId, editor.id)
  assert.equal(result.state, 'approved')
  assert.equal(draft().state, 'draft')
})

test('returned changes require a useful note and a fresh approval after editing', () => {
  let item = applyCommand(owner, draft(), command(draft(), 'submit'), now)
  assert.throws(() => applyCommand(editor, item, command(item, 'request_changes', { note: 'short' }), now))
  item = applyCommand(editor, item, command(item, 'request_changes', { note: 'Please verify the sources for the summary.' }), now)
  item = applyCommand(owner, item, command(item, 'save', { content: { ...content(), title: 'Updated sources for editorial review' } }), now)
  assert.equal(item.reviewerId, null)
  assert.equal(item.state, 'changes_requested')
  assert.throws(() => applyCommand(owner, item, command(item, 'publish'), now))
})

test('optimistic revision checks and kind immutability prevent accidental overwrites', () => {
  assert.throws(() => applyCommand(owner, draft(), { ...command(draft(), 'submit'), revision: 2 }, now), /berubah/)
  assert.throws(() => applyCommand(owner, draft(), command(draft(), 'save', { content: { ...content(), kind: 'video' } }), now), /Jenis/)
  assert.throws(() => parseCommand({ action: 'save', revision: 1.5, content: content() }))
})

test('calendar validation rejects rolled-over dates, ambiguous zones and past schedules', () => {
  for (const scheduledAt of ['2026-02-30T12:00:00Z', '2026-01-11T12:00', '2026-13-01T12:00:00Z']) {
    assert.throws(() => command(approved(), 'schedule', { scheduledAt }))
  }
  assert.throws(() => applyCommand(owner, approved(), command(approved(), 'schedule', { scheduledAt: now.toISOString() }), now))
})

test('scheduled publication is gated by time; reopening invalidates approval', () => {
  const item = approved()
  const scheduled = applyCommand(owner, item, command(item, 'schedule', { scheduledAt: '2026-01-11T12:00:00Z' }), now)
  assert.throws(() => applyCommand(owner, scheduled, command(scheduled, 'publish'), now), /belum tiba/)
  const published = applyCommand(owner, scheduled, command(scheduled, 'publish'), new Date('2026-01-11T12:01:00Z'))
  assert.equal(published.state, 'published')
  assert.equal(published.scheduledAt, null)
  const reopened = applyCommand(owner, published, command(published, 'reopen'), now)
  assert.equal(reopened.reviewerId, null)
  assert.equal(reopened.reviewChecks.accuracy, false)
})

test('snapshot comparisons, counts and CSV output support review without formula execution', () => {
  const before = draft()
  const after = { ...before, title: '=SUM(1,2)', tags: ['different'] }
  assert.deepEqual(compareSnapshots(before, after).map((change) => change.field), ['title', 'tags'])
  assert.match(editorialCsv([after]), /'=SUM/)
  assert.equal(editorialSummary([before, { ...before, state: 'scheduled', scheduledAt: now.toISOString() }], now).overdue, 1)
})

test('reading input validates fractions, cross-field types and note limits', () => {
  const input = { revision: 1, note: 'A private synthetic note', position: 'Part 2', progress: 50, collectionId: null }
  assert.equal(reading.readingUpdate(input).progress, 50)
  for (const progress of [-1, 101, 1.5, '50', null]) assert.throws(() => reading.readingUpdate({ ...input, progress }))
  assert.throws(() => reading.readingUpdate({ ...input, note: 'x'.repeat(4001) }))
  assert.throws(() => reading.collectionInput({ name: 'A', description: '', archived: false }))
})

test('reading filters, totals and CSV work for empty, partial and completed libraries', () => {
  const entries = [0, 50, 100].map((progress, index) => ({ id: String(index), title: 'Useful reading', note: index ? '' : '=private', progress, collectionId: null, collectionName: null, updatedAt: now.toISOString() }))
  assert.deepEqual(reading.readingStats([]), { total: 0, complete: 0, started: 0, unread: 0, average: 0 })
  assert.equal(reading.readingStats(entries).average, 50)
  assert.equal(reading.filterReading(entries, 'private', 'unread', 'none').length, 1)
  assert.equal(reading.filterReading(entries, '', 'complete', '').length, 1)
  assert.match(reading.readingCsv(entries), /'=private/)
})

test('browser origin uses the request Host while rejecting cross-site and malformed origins', () => {
  const headers = new Headers({ host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' })
  assert.equal(origin.sameOriginRequest(headers, 'http://localhost:3000/api/editorial'), true)
  for (const value of ['http://other.invalid', 'null', 'http://127.0.0.1:3001', 'http://user@127.0.0.1:3000']) {
    headers.set('origin', value)
    assert.equal(origin.sameOriginRequest(headers, 'http://localhost:3000/api/editorial'), false)
  }
  headers.set('origin', 'http://127.0.0.1:3000')
  headers.set('sec-fetch-site', 'cross-site')
  assert.equal(origin.sameOriginRequest(headers, 'http://localhost:3000/api/editorial'), false)
})
