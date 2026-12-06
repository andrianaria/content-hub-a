import { randomUUID } from "node:crypto"
import { query } from "../db"
import {
  EditorialError, applyCommand, createDraft, itemIdentifier, isEditorialState, parseCommand, parseDraft,
  type EditorialActor, type EditorialEvent, type EditorialItem, type EditorialState,
} from "./domain"

type Row = Record<string, unknown>

function timestamp(value: unknown): string | null {
  if (!value) return null
  return new Date(value as string).toISOString()
}

function itemFromRow(row: Row): EditorialItem {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    kind: row.kind as EditorialItem["kind"],
    title: String(row.title),
    summary: String(row.summary),
    body: String(row.body),
    videoUrl: String(row.video_url),
    thumbnail: String(row.thumbnail),
    tags: row.tags as string[],
    premium: Boolean(row.premium),
    state: row.state as EditorialState,
    revision: Number(row.revision),
    scheduledAt: timestamp(row.scheduled_at),
    publishedAt: timestamp(row.published_at),
    createdAt: timestamp(row.created_at)!,
    updatedAt: timestamp(row.updated_at)!,
    lastNote: String(row.last_note),
    reviewerId: row.reviewer_id == null ? null : String(row.reviewer_id),
    reviewChecks: {
      accuracy: Boolean((row.review_checks as Row)?.accuracy),
      rights: Boolean((row.review_checks as Row)?.rights),
      accessibility: Boolean((row.review_checks as Row)?.accessibility),
    },
    publicId: row.public_id == null ? null : Number(row.public_id),
  }
}

const publicationJoin = `
  LEFT JOIN articles a ON e.kind = 'article' AND a.source_editorial_id = e.id
  LEFT JOIN videos v ON e.kind = 'video' AND v.source_editorial_id = e.id`

export async function loadActor(userId: string): Promise<EditorialActor> {
  const users = await query<{ id: string; editorial_role: string }>(
    "SELECT id, editorial_role FROM users WHERE id = $1", [userId],
  )
  if (!users.length) throw new EditorialError("unauthenticated", "Sesi tidak lagi tersedia.")
  return { id: users[0].id, role: users[0].editorial_role === "editor" ? "editor" : "author" }
}

export interface EditorialFilters {
  state?: string
  kind?: string
  search?: string
  mine?: boolean
}

export async function listItems(actor: EditorialActor, filters: EditorialFilters = {}): Promise<EditorialItem[]> {
  const search = (filters.search ?? "").trim()
  if (search.length > 120) throw new EditorialError("invalid", "Pencarian maksimal 120 karakter.")
  if (filters.state && !isEditorialState(filters.state)) throw new EditorialError("invalid", "Filter status tidak valid.")
  if (filters.kind && !["article", "video"].includes(filters.kind)) throw new EditorialError("invalid", "Filter jenis tidak valid.")
  const rows = await query(`
    SELECT e.*, COALESCE(a.id, v.id) AS public_id
    FROM editorial_items e ${publicationJoin}
    WHERE ($1::boolean OR e.owner_id = $2)
      AND ($3 = '' OR e.state = $3)
      AND ($4 = '' OR e.kind = $4)
      AND ($5 = '' OR strpos(lower(e.title || ' ' || e.summary || ' ' || array_to_string(e.tags, ' ')), lower($5)) > 0)
    ORDER BY e.updated_at DESC, e.id
    LIMIT 200
  `, [actor.role === "editor" && !filters.mine, actor.id, filters.state ?? "", filters.kind ?? "", search])
  return rows.map(itemFromRow)
}

export async function getItem(actor: EditorialActor, id: string): Promise<EditorialItem> {
  itemIdentifier(id)
  const rows = await query(`
    SELECT e.*, COALESCE(a.id, v.id) AS public_id
    FROM editorial_items e ${publicationJoin}
    WHERE e.id = $1 AND ($2::boolean OR e.owner_id = $3)
  `, [id, actor.role === "editor", actor.id])
  if (!rows.length) throw new EditorialError("missing", "Konten tidak ditemukan.")
  return itemFromRow(rows[0])
}

export async function getHistory(actor: EditorialActor, id: string): Promise<EditorialEvent[]> {
  await getItem(actor, id)
  const rows = await query(`
    SELECT * FROM editorial_events WHERE item_id = $1 ORDER BY revision DESC LIMIT 100
  `, [id])
  return rows.map((row) => ({
    id: Number(row.id),
    itemId: String(row.item_id),
    actorId: String(row.actor_id),
    action: String(row.action),
    revision: Number(row.revision),
    note: String(row.note),
    createdAt: timestamp(row.created_at)!,
    snapshot: itemFromRow(row.snapshot as Row),
  }))
}

export async function addItem(actor: EditorialActor, input: unknown): Promise<EditorialItem> {
  const item = createDraft(actor, parseDraft(input), randomUUID())
  const rows = await query(`
    WITH created AS (
      INSERT INTO editorial_items(id, owner_id, kind, title, summary, body, video_url, thumbnail, tags, premium)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::text[], $10)
      RETURNING *
    ), logged AS (
      INSERT INTO editorial_events(item_id, actor_id, action, revision, snapshot)
      SELECT id, $2, 'create', revision, to_jsonb(created) FROM created
    )
    SELECT * FROM created
  `, [item.id, actor.id, item.kind, item.title, item.summary, item.body, item.videoUrl, item.thumbnail, item.tags, item.premium])
  return itemFromRow(rows[0])
}

export async function changeItem(actor: EditorialActor, id: string, input: unknown): Promise<EditorialItem> {
  const current = await getItem(actor, id)
  const command = parseCommand(input)
  const next = applyCommand(actor, current, command)
  const values: unknown[] = [
    id, current.revision, current.state, next.title, next.summary, next.body, next.videoUrl,
    next.thumbnail, next.tags, next.premium, next.state, next.scheduledAt, next.publishedAt,
    command.note, actor.id, command.action, actor.role === "editor",
    JSON.stringify(next.reviewChecks), next.reviewerId,
  ]
  let publicMutation = ""
  if (command.action === "publish" && next.kind === "article") {
    publicMutation = `, released AS (
      INSERT INTO articles(title, content, thumbnail, author_id, is_premium, source_editorial_id, publication_status)
      SELECT title, body, NULLIF(thumbnail, ''), owner_id, premium, id, 'published' FROM changed
      ON CONFLICT (source_editorial_id) DO UPDATE SET
        title = EXCLUDED.title, content = EXCLUDED.content, thumbnail = EXCLUDED.thumbnail,
        is_premium = EXCLUDED.is_premium, publication_status = 'published', updated_at = NOW()
      RETURNING id
    )`
  } else if (command.action === "publish") {
    publicMutation = `, released AS (
      INSERT INTO videos(title, url, description, thumbnail, author_id, is_premium, source_editorial_id, publication_status)
      SELECT title, video_url, summary, NULLIF(thumbnail, ''), owner_id, premium, id, 'published' FROM changed
      ON CONFLICT (source_editorial_id) DO UPDATE SET
        title = EXCLUDED.title, url = EXCLUDED.url, description = EXCLUDED.description,
        thumbnail = EXCLUDED.thumbnail, is_premium = EXCLUDED.is_premium,
        publication_status = 'published', updated_at = NOW()
      RETURNING id
    )`
  } else if (command.action === "archive") {
    publicMutation = `, hidden_articles AS (
      UPDATE articles SET publication_status = 'archived', updated_at = NOW()
      WHERE source_editorial_id IN (SELECT id FROM changed)
    ), hidden_videos AS (
      UPDATE videos SET publication_status = 'archived', updated_at = NOW()
      WHERE source_editorial_id IN (SELECT id FROM changed)
    )`
  }
  const rows = await query(`
    WITH changed AS (
      UPDATE editorial_items SET
        title = $4, summary = $5, body = $6, video_url = $7, thumbnail = $8,
        tags = $9::text[], premium = $10, state = $11, scheduled_at = $12,
        published_at = $13, last_note = $14, revision = revision + 1, updated_at = NOW()
        , review_checks = $18::jsonb, reviewer_id = $19
      WHERE id = $1 AND revision = $2 AND state = $3 AND ($17::boolean OR owner_id = $15)
      RETURNING *
    ), logged AS (
      INSERT INTO editorial_events(item_id, actor_id, action, revision, note, snapshot)
      SELECT id, $15, $16, revision, $14, to_jsonb(changed) FROM changed
    ) ${publicMutation}
    SELECT * FROM changed
  `, values)
  if (!rows.length) throw new EditorialError("conflict", "Konten berubah. Muat ulang sebelum melanjutkan.")
  return getItem(actor, id)
}

export async function dueItems(actor: EditorialActor): Promise<EditorialItem[]> {
  if (actor.role !== "editor") throw new EditorialError("forbidden", "Antrean terbit hanya tersedia untuk editor.")
  const rows = await query(`
    SELECT e.*, COALESCE(a.id, v.id) AS public_id FROM editorial_items e ${publicationJoin}
    WHERE e.state = 'scheduled' AND e.scheduled_at <= NOW()
    ORDER BY e.scheduled_at, e.id LIMIT 50
  `)
  return rows.map(itemFromRow)
}

export async function publishDue(actor: EditorialActor) {
  const due = await dueItems(actor)
  const results: Array<{ id: string; published: boolean; error?: string }> = []
  for (const item of due) {
    try {
      await changeItem(actor, item.id, { action: "publish", revision: item.revision, note: "Penerbitan antrean jatuh tempo" })
      results.push({ id: item.id, published: true })
    } catch (error) {
      results.push({
        id: item.id,
        published: false,
        error: error instanceof EditorialError ? error.message : "Item ini belum diterbitkan. Coba lagi setelah layanan diperiksa.",
      })
    }
  }
  return results
}
