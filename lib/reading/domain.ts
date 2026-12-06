import { EditorialError, itemIdentifier, positiveInteger, record, type ContentKind } from "../editorial/domain"

export interface ReadingCollection {
  id: string
  name: string
  description: string
  archived: boolean
  revision: number
  count: number
}

export interface ReadingEntry {
  id: string
  kind: ContentKind
  contentId: number
  title: string
  premium: boolean
  available: boolean
  collectionId: string | null
  collectionName: string | null
  note: string
  progress: number
  position: string
  revision: number
  updatedAt: string
}

function boundedText(value: unknown, field: string, maximum: number): string {
  if (typeof value !== "string" || value.length > maximum || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(value)) {
    throw new EditorialError("invalid", `${field} harus berupa teks maksimal ${maximum} karakter.`)
  }
  return value.trim()
}

export function collectionInput(value: unknown) {
  const input = record(value)
  const name = boundedText(input.name, "Nama koleksi", 60)
  if (name.length < 2) throw new EditorialError("invalid", "Nama koleksi minimal dua karakter.")
  if (typeof input.archived !== "boolean") throw new EditorialError("invalid", "Status koleksi tidak valid.")
  return { name, description: boundedText(input.description, "Deskripsi", 240), archived: input.archived }
}

export function bookmarkInput(value: unknown) {
  const input = record(value)
  if (input.kind !== "article" && input.kind !== "video") throw new EditorialError("invalid", "Jenis konten tidak valid.")
  return {
    kind: input.kind as ContentKind,
    contentId: positiveInteger(input.contentId, "ID konten"),
    collectionId: input.collectionId == null ? null : itemIdentifier(input.collectionId),
  }
}

export function readingUpdate(value: unknown) {
  const input = record(value)
  if (typeof input.progress !== "number" || !Number.isInteger(input.progress) || input.progress < 0 || input.progress > 100) {
    throw new EditorialError("invalid", "Progres harus bilangan bulat antara 0 dan 100.")
  }
  return {
    revision: positiveInteger(input.revision, "Revisi"),
    note: boundedText(input.note, "Catatan", 4_000),
    position: boundedText(input.position, "Penanda posisi", 140),
    progress: input.progress,
    collectionId: input.collectionId == null || input.collectionId === "" ? null : itemIdentifier(input.collectionId),
  }
}

export function readingStats(entries: ReadingEntry[]) {
  const complete = entries.filter((entry) => entry.progress === 100).length
  const started = entries.filter((entry) => entry.progress > 0 && entry.progress < 100).length
  return {
    total: entries.length,
    complete,
    started,
    unread: entries.length - complete - started,
    average: entries.length ? Math.round(entries.reduce((sum, entry) => sum + entry.progress, 0) / entries.length) : 0,
  }
}

export function filterReading(entries: ReadingEntry[], search: string, state: string, collection: string) {
  const needle = search.trim().toLocaleLowerCase()
  return entries.filter((entry) => {
    if (collection && (collection === "none" ? entry.collectionId !== null : entry.collectionId !== collection)) return false
    if (state === "complete" && entry.progress !== 100) return false
    if (state === "started" && (entry.progress === 0 || entry.progress === 100)) return false
    if (state === "unread" && entry.progress !== 0) return false
    return !needle || `${entry.title} ${entry.note} ${entry.collectionName ?? ""}`.toLocaleLowerCase().includes(needle)
  })
}

export function readingCsv(entries: ReadingEntry[]): string {
  function cell(value: unknown) {
    const text = String(value ?? "")
    const safe = /^[\s\u0000-\u001f]*[=+\-@]/.test(text) ? "'" + text : text
    return '"' + safe.replaceAll('"', '""') + '"'
  }
  const rows = [
    ["Jenis", "ID konten", "Judul", "Koleksi", "Progres persen", "Posisi", "Catatan", "Tersedia", "Diperbarui UTC"],
    ...entries.map((entry) => [entry.kind, entry.contentId, entry.title, entry.collectionName, entry.progress, entry.position, entry.note, entry.available, entry.updatedAt]),
  ]
  return "\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n"
}
