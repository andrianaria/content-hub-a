export const editorialStates = [
  "draft", "in_review", "changes_requested", "approved", "scheduled", "published", "archived",
] as const

export type EditorialState = typeof editorialStates[number]
export type ContentKind = "article" | "video"
export type EditorialRole = "author" | "editor"
export type EditorialAction =
  | "save" | "submit" | "request_changes" | "approve" | "schedule"
  | "cancel_schedule" | "publish" | "archive" | "reopen"

export interface EditorialActor {
  id: string
  role: EditorialRole
}

export interface DraftContent {
  kind: ContentKind
  title: string
  summary: string
  body: string
  videoUrl: string
  thumbnail: string
  tags: string[]
  premium: boolean
}

export interface EditorialItem extends DraftContent {
  id: string
  ownerId: string
  state: EditorialState
  revision: number
  scheduledAt: string | null
  createdAt: string
  updatedAt: string
  publishedAt: string | null
  publicId: number | null
  lastNote: string
  reviewerId: string | null
  reviewChecks: ReviewChecks
}

export interface ReviewChecks {
  accuracy: boolean
  rights: boolean
  accessibility: boolean
}

export const reviewCheckLabels: Record<keyof ReviewChecks, string> = {
  accuracy: "Isi dan sumber informasi sudah diperiksa",
  rights: "Hak penggunaan teks, gambar, dan video sudah diperiksa",
  accessibility: "Judul, ringkasan, dan materi sudah diperiksa keterbacaannya",
}

export interface EditorialEvent {
  id: number
  itemId: string
  actorId: string
  action: string
  revision: number
  note: string
  createdAt: string
  snapshot: EditorialItem
}

export interface EditorialCommand {
  action: EditorialAction
  revision: number
  note: string
  scheduledAt: string | null
  content?: DraftContent
  reviewChecks?: ReviewChecks
}

export interface ValidationIssue {
  field: string
  message: string
}

export class EditorialError extends Error {
  constructor(
    public code: "invalid" | "forbidden" | "missing" | "conflict" | "unauthenticated",
    message: string,
    public issues: ValidationIssue[] = [],
  ) {
    super(message)
    this.name = "EditorialError"
  }
}

export const stateLabels: Record<EditorialState, string> = {
  draft: "Draft",
  in_review: "Menunggu review",
  changes_requested: "Perlu revisi",
  approved: "Disetujui",
  scheduled: "Terjadwal",
  published: "Terbit",
  archived: "Diarsipkan",
}

const actions: EditorialAction[] = [
  "save", "submit", "request_changes", "approve", "schedule", "cancel_schedule",
  "publish", "archive", "reopen",
]

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new EditorialError("invalid", "Data harus berupa objek.")
  }
  return value as Record<string, unknown>
}

function text(value: unknown, field: string, maximum: number): string {
  if (typeof value !== "string") {
    throw new EditorialError("invalid", "Periksa isian konten.", [{ field, message: "Isi dengan teks." }])
  }
  const clean = value.replace(/\r\n/g, "\n").trim()
  if (clean.length > maximum || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(clean)) {
    throw new EditorialError("invalid", "Periksa isian konten.", [
      { field, message: `Maksimum ${maximum} karakter, tanpa karakter kontrol.` },
    ])
  }
  return clean
}

export function isEditorialState(value: unknown): value is EditorialState {
  return editorialStates.includes(value as EditorialState)
}

export function positiveInteger(value: unknown, field: string, maximum = 2_147_483_647): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > maximum) {
    throw new EditorialError("invalid", `${field} harus bilangan bulat positif.`)
  }
  return value
}

export function itemIdentifier(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)) {
    throw new EditorialError("invalid", "ID konten tidak valid.")
  }
  return value.toLowerCase()
}

function thumbnailPath(value: string): boolean {
  if (!value) return true
  return /^\/(?!\/)[a-zA-Z0-9/_-]+\.(svg|png|jpe?g|webp)$/.test(value)
}

function videoAddress(value: string): boolean {
  if (!value) return true
  try {
    const url = new URL(value)
    return url.protocol === "https:" && !url.username && !url.password &&
      ["www.youtube.com", "youtube.com", "youtu.be", "player.vimeo.com", "vimeo.com"].includes(url.hostname)
  } catch {
    return false
  }
}

export function parseDraft(value: unknown): DraftContent {
  const input = record(value)
  if (input.kind !== "article" && input.kind !== "video") {
    throw new EditorialError("invalid", "Jenis konten harus artikel atau video.")
  }
  if (typeof input.premium !== "boolean") {
    throw new EditorialError("invalid", "Pilihan premium tidak valid.")
  }
  if (!Array.isArray(input.tags) || input.tags.length > 8) {
    throw new EditorialError("invalid", "Gunakan paling banyak delapan tag.")
  }
  const tags = [...new Set(input.tags.map((tag) => text(tag, "tags", 32).toLowerCase()).filter(Boolean))]
  const draft: DraftContent = {
    kind: input.kind,
    title: text(input.title, "title", 180),
    summary: text(input.summary, "summary", 600),
    body: text(input.body, "body", 60_000),
    videoUrl: text(input.videoUrl, "videoUrl", 1_000),
    thumbnail: text(input.thumbnail, "thumbnail", 240),
    tags,
    premium: input.premium,
  }
  const issues: ValidationIssue[] = []
  if (draft.title.length < 3) issues.push({ field: "title", message: "Judul minimal tiga karakter." })
  if (!thumbnailPath(draft.thumbnail)) {
    issues.push({ field: "thumbnail", message: "Gunakan path gambar lokal, misalnya /illustrations/article.svg." })
  }
  if (!videoAddress(draft.videoUrl)) {
    issues.push({ field: "videoUrl", message: "Gunakan URL HTTPS YouTube atau Vimeo." })
  }
  if (draft.kind === "article" && draft.videoUrl) {
    issues.push({ field: "videoUrl", message: "Artikel tidak memakai URL video." })
  }
  if (issues.length) throw new EditorialError("invalid", "Periksa isian konten.", issues)
  return draft
}

export function readiness(content: DraftContent): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  if (content.title.length < 8) issues.push({ field: "title", message: "Lengkapi judul, minimal delapan karakter." })
  if (content.summary.length < 30) issues.push({ field: "summary", message: "Ringkasan minimal 30 karakter." })
  if (!content.tags.length) issues.push({ field: "tags", message: "Tambahkan setidaknya satu tag." })
  if (content.kind === "article" && content.body.length < 160) {
    issues.push({ field: "body", message: "Isi artikel minimal 160 karakter sebelum review." })
  }
  if (content.kind === "video" && !content.videoUrl) {
    issues.push({ field: "videoUrl", message: "URL video diperlukan sebelum review." })
  }
  return issues
}

function scheduleDate(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)) {
    throw new EditorialError("invalid", "Jadwal harus tanggal dan waktu UTC yang lengkap.")
  }
  const date = new Date(value)
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 19) !== value.slice(0, 19)) {
    throw new EditorialError("invalid", "Tanggal jadwal tidak valid.")
  }
  return date.toISOString()
}

export function parseCommand(value: unknown): EditorialCommand {
  const input = record(value)
  if (!actions.includes(input.action as EditorialAction)) {
    throw new EditorialError("invalid", "Aksi editorial tidak dikenali.")
  }
  const action = input.action as EditorialAction
  let reviewChecks: ReviewChecks | undefined
  if (action === "approve") {
    const checks = record(input.reviewChecks)
    if (typeof checks.accuracy !== "boolean" || typeof checks.rights !== "boolean" || typeof checks.accessibility !== "boolean") {
      throw new EditorialError("invalid", "Lengkapi tiga pemeriksaan editorial.")
    }
    reviewChecks = { accuracy: checks.accuracy, rights: checks.rights, accessibility: checks.accessibility }
  }
  return {
    action,
    revision: positiveInteger(input.revision, "Revisi"),
    note: text(input.note ?? "", "note", 1_000),
    scheduledAt: scheduleDate(input.scheduledAt),
    ...(action === "save" ? { content: parseDraft(input.content) } : {}),
    reviewChecks,
  }
}

export function canRead(actor: EditorialActor, item: EditorialItem): boolean {
  return actor.role === "editor" || actor.id === item.ownerId
}

export function canEdit(actor: EditorialActor, item: EditorialItem): boolean {
  return canRead(actor, item) && ["draft", "changes_requested"].includes(item.state)
}

export function availableActions(actor: EditorialActor, item: EditorialItem): EditorialAction[] {
  if (!canRead(actor, item)) return []
  const result: EditorialAction[] = []
  if (canEdit(actor, item)) result.push("save", "submit")
  if (item.state === "in_review" && actor.role === "editor" && actor.id !== item.ownerId) {
    result.push("approve", "request_changes")
  }
  if (item.state === "approved") result.push("schedule", "publish")
  if (item.state === "scheduled") result.push("cancel_schedule", "publish")
  if (["published", "archived", "approved"].includes(item.state)) result.push("reopen")
  if (item.state !== "archived") result.push("archive")
  return result
}

export function applyCommand(
  actor: EditorialActor,
  item: EditorialItem,
  command: EditorialCommand,
  now = new Date(),
): EditorialItem {
  if (!canRead(actor, item)) throw new EditorialError("missing", "Konten tidak ditemukan.")
  if (command.revision !== item.revision) {
    throw new EditorialError("conflict", "Konten berubah. Muat ulang sebelum melanjutkan.")
  }
  if (!availableActions(actor, item).includes(command.action)) {
    throw new EditorialError("forbidden", "Aksi ini tidak tersedia pada status dan peran saat ini.")
  }
  const next: EditorialItem = {
    ...item,
    tags: [...item.tags],
    revision: item.revision + 1,
    updatedAt: now.toISOString(),
    lastNote: command.note,
    reviewChecks: { ...item.reviewChecks },
  }
  if (["save", "submit", "reopen", "request_changes"].includes(command.action)) {
    next.reviewerId = null
    next.reviewChecks = { accuracy: false, rights: false, accessibility: false }
  }
  if (command.action === "save") {
    if (!command.content || command.content.kind !== item.kind) {
      throw new EditorialError("invalid", "Jenis konten tidak dapat diganti.")
    }
    Object.assign(next, command.content)
  }
  if (["submit", "approve", "schedule", "publish"].includes(command.action)) {
    const issues = readiness(next)
    if (issues.length) throw new EditorialError("invalid", "Konten belum siap ditinjau atau diterbitkan.", issues)
  }
  switch (command.action) {
    case "submit":
      next.state = "in_review"
      next.scheduledAt = null
      break
    case "request_changes":
      if (command.note.length < 10) throw new EditorialError("invalid", "Jelaskan permintaan revisi, minimal 10 karakter.")
      next.state = "changes_requested"
      break
    case "approve":
      if (!command.reviewChecks || !Object.values(command.reviewChecks).every(Boolean)) {
        throw new EditorialError("invalid", "Semua pemeriksaan editorial harus diselesaikan sebelum persetujuan.")
      }
      next.state = "approved"
      next.reviewerId = actor.id
      next.reviewChecks = { ...command.reviewChecks }
      break
    case "schedule": {
      const time = command.scheduledAt ? Date.parse(command.scheduledAt) : NaN
      const distance = time - now.getTime()
      if (!Number.isFinite(time) || distance < 60_000 || distance > 366 * 86_400_000) {
        throw new EditorialError("invalid", "Pilih jadwal setidaknya satu menit dan paling lama satu tahun ke depan.")
      }
      next.state = "scheduled"
      next.scheduledAt = command.scheduledAt
      break
    }
    case "cancel_schedule":
      next.state = "approved"
      next.scheduledAt = null
      break
    case "publish":
      if (item.state === "scheduled" && (!item.scheduledAt || Date.parse(item.scheduledAt) > now.getTime())) {
        throw new EditorialError("invalid", "Jadwal penerbitan belum tiba.")
      }
      next.state = "published"
      next.publishedAt = now.toISOString()
      next.scheduledAt = null
      break
    case "archive":
      if (command.note.length < 5) throw new EditorialError("invalid", "Tambahkan alasan pengarsipan.")
      next.state = "archived"
      next.scheduledAt = null
      break
    case "reopen":
      next.state = "draft"
      next.scheduledAt = null
      break
  }
  return next
}

export function createDraft(actor: EditorialActor, content: DraftContent, id: string, now = new Date()): EditorialItem {
  return {
    ...content,
    id: itemIdentifier(id),
    ownerId: actor.id,
    state: "draft",
    revision: 1,
    scheduledAt: null,
    publishedAt: null,
    publicId: null,
    lastNote: "",
    reviewerId: null,
    reviewChecks: { accuracy: false, rights: false, accessibility: false },
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  }
}

export interface SnapshotChange {
  field: string
  before: string
  after: string
}

export function compareSnapshots(previous: EditorialItem, current: EditorialItem): SnapshotChange[] {
  const fields: Array<keyof DraftContent> = ["title", "summary", "body", "videoUrl", "thumbnail", "tags", "premium"]
  return fields.flatMap((field) => {
    const before = Array.isArray(previous[field]) ? (previous[field] as string[]).join(", ") : String(previous[field])
    const after = Array.isArray(current[field]) ? (current[field] as string[]).join(", ") : String(current[field])
    return before === after ? [] : [{ field, before, after }]
  })
}

export function editorialSummary(items: EditorialItem[], now = new Date()) {
  const counts = Object.fromEntries(editorialStates.map((state) => [state, 0])) as Record<EditorialState, number>
  let overdue = 0
  for (const item of items) {
    counts[item.state] += 1
    if (item.state === "scheduled" && item.scheduledAt && Date.parse(item.scheduledAt) <= now.getTime()) overdue += 1
  }
  return { counts, overdue, total: items.length }
}

function csvCell(value: unknown): string {
  let cell = String(value ?? "")
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(cell)) cell = "'" + cell
  return `"${cell.replaceAll('"', '""')}"`
}

export function editorialCsv(items: EditorialItem[]): string {
  const header = ["ID", "Jenis", "Judul", "Status", "Revisi", "Pemilik", "Premium", "Tag", "Jadwal UTC", "Diperbarui UTC"]
  const rows = items.map((item) => [
    item.id, item.kind, item.title, item.state, item.revision, item.ownerId,
    item.premium ? "yes" : "no", item.tags.join("; "), item.scheduledAt, item.updatedAt,
  ])
  return "\uFEFF" + [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n"
}
