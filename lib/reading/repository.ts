import { randomUUID } from "node:crypto"
import { query } from "../db"
import { EditorialError, itemIdentifier, positiveInteger, record } from "../editorial/domain"
import { bookmarkInput, collectionInput, readingUpdate, type ReadingCollection, type ReadingEntry } from "./domain"

type Row = Record<string, unknown>

function collection(row: Row): ReadingCollection {
  return {
    id: String(row.id), name: String(row.name), description: String(row.description),
    archived: Boolean(row.archived), revision: Number(row.revision), count: Number(row.count ?? 0),
  }
}

export async function listCollections(ownerId: string): Promise<ReadingCollection[]> {
  const rows = await query(`
    SELECT c.*, count(e.id) AS count FROM reading_collections c
    LEFT JOIN reading_entries e ON e.collection_id = c.id AND e.owner_id = c.owner_id
    WHERE c.owner_id = $1 GROUP BY c.id ORDER BY c.archived, lower(c.name), c.id
  `, [ownerId])
  return rows.map(collection)
}

function duplicateName(error: unknown): never {
  if ((error as { code?: string })?.code === "23505") throw new EditorialError("invalid", "Nama koleksi sudah digunakan.")
  throw error
}

export async function createCollection(ownerId: string, value: unknown): Promise<ReadingCollection> {
  const input = collectionInput(value)
  try {
    const rows = await query(`
      INSERT INTO reading_collections(id, owner_id, name, description, archived)
      VALUES ($1, $2, $3, $4, $5) RETURNING *
    `, [randomUUID(), ownerId, input.name, input.description, input.archived])
    return collection(rows[0])
  } catch (error) {
    return duplicateName(error)
  }
}

export async function updateCollection(ownerId: string, id: string, value: unknown): Promise<ReadingCollection> {
  itemIdentifier(id)
  const input = collectionInput(value)
  const revision = positiveInteger(record(value).revision, "Revisi")
  try {
    const rows = await query(`
      UPDATE reading_collections SET name = $3, description = $4, archived = $5,
        revision = revision + 1, updated_at = NOW()
      WHERE id = $1 AND owner_id = $2 AND revision = $6 RETURNING *
    `, [id, ownerId, input.name, input.description, input.archived, revision])
    if (!rows.length) throw new EditorialError("conflict", "Koleksi berubah atau tidak tersedia. Muat ulang daftar.")
    return collection(rows[0])
  } catch (error) {
    return duplicateName(error)
  }
}

export async function listReading(ownerId: string, id: string | null = null, all = false): Promise<ReadingEntry[]> {
  const rows = await query(`
    SELECT r.*, c.name AS collection_name,
      COALESCE(a.title, v.title, 'Konten tidak tersedia') AS content_title,
      COALESCE(a.is_premium, v.is_premium, FALSE) AS premium,
      COALESCE(a.publication_status, v.publication_status, '') = 'published' AS available
    FROM reading_entries r
    LEFT JOIN reading_collections c ON c.id = r.collection_id AND c.owner_id = r.owner_id
    LEFT JOIN articles a ON r.kind = 'article' AND a.id = r.content_id
    LEFT JOIN videos v ON r.kind = 'video' AND v.id = r.content_id
    WHERE r.owner_id = $1 AND ($2::uuid IS NULL OR r.id = $2)
    ORDER BY r.updated_at DESC, r.id LIMIT (CASE WHEN $3::boolean THEN NULL ELSE 500 END)
  `, [ownerId, id, all])
  return rows.map((row) => ({
    id: String(row.id), kind: row.kind as ReadingEntry["kind"], contentId: Number(row.content_id),
    title: String(row.content_title), premium: Boolean(row.premium), available: Boolean(row.available),
    collectionId: row.collection_id == null ? null : String(row.collection_id),
    collectionName: row.collection_name == null ? null : String(row.collection_name),
    note: String(row.note), progress: Number(row.progress), position: String(row.position),
    revision: Number(row.revision), updatedAt: new Date(row.updated_at as string).toISOString(),
  }))
}

async function requireCollection(ownerId: string, id: string | null) {
  if (!id) return
  const rows = await query("SELECT id FROM reading_collections WHERE id = $1 AND owner_id = $2 AND NOT archived", [id, ownerId])
  if (!rows.length) throw new EditorialError("invalid", "Pilih koleksi aktif milik Anda.")
}

export async function addBookmark(ownerId: string, value: unknown) {
  const input = bookmarkInput(value)
  await requireCollection(ownerId, input.collectionId)
  const table = input.kind === "article" ? "articles" : "videos"
  const rows = await query(`
    INSERT INTO reading_entries(id, owner_id, kind, content_id, collection_id)
    SELECT $1::uuid, $2, $3, id, $5::uuid FROM ${table}
    WHERE id = $4 AND publication_status = 'published'
      AND ($5::uuid IS NULL OR EXISTS (
        SELECT 1 FROM reading_collections WHERE id = $5 AND owner_id = $2 AND NOT archived
      ))
    ON CONFLICT (owner_id, kind, content_id) DO NOTHING RETURNING id
  `, [randomUUID(), ownerId, input.kind, input.contentId, input.collectionId])
  if (!rows.length) {
    const existing = await query("SELECT id FROM reading_entries WHERE owner_id = $1 AND kind = $2 AND content_id = $3", [ownerId, input.kind, input.contentId])
    if (existing.length) return { id: String(existing[0].id), created: false }
    throw new EditorialError("missing", "Konten tidak tersedia untuk disimpan.")
  }
  return { id: String(rows[0].id), created: true }
}

export async function updateReading(ownerId: string, id: string, value: unknown) {
  itemIdentifier(id)
  const input = readingUpdate(value)
  const existing = await query("SELECT collection_id FROM reading_entries WHERE id = $1 AND owner_id = $2", [id, ownerId])
  if (!existing.length) throw new EditorialError("missing", "Bookmark tidak ditemukan.")
  if ((existing[0].collection_id ?? null) !== input.collectionId) await requireCollection(ownerId, input.collectionId)
  const rows = await query(`
    UPDATE reading_entries SET note = $3, progress = $4, position = $5, collection_id = $6,
      revision = revision + 1, updated_at = NOW()
    WHERE id = $1 AND owner_id = $2 AND revision = $7
      AND ($6::uuid IS NULL OR $6 = collection_id OR EXISTS (
        SELECT 1 FROM reading_collections WHERE id = $6 AND owner_id = $2 AND NOT archived
      )) RETURNING id
  `, [id, ownerId, input.note, input.progress, input.position, input.collectionId, input.revision])
  if (!rows.length) throw new EditorialError("conflict", "Catatan atau koleksi berubah. Muat ulang sebelum menyimpan.")
  return { id: String(rows[0].id), entry: (await listReading(ownerId, id))[0] }
}

export async function removeBookmark(ownerId: string, id: string, revision: number) {
  itemIdentifier(id)
  positiveInteger(revision, "Revisi")
  const rows = await query("DELETE FROM reading_entries WHERE id = $1 AND owner_id = $2 AND revision = $3 RETURNING id", [id, ownerId, revision])
  if (!rows.length) throw new EditorialError("conflict", "Catatan berubah atau tidak tersedia. Muat ulang daftar.")
  return { removed: true }
}
