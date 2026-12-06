import type { ValidationIssue } from "@/lib/editorial/domain"

export class EditorialRequestError extends Error {
  constructor(message: string, public status: number, public issues: ValidationIssue[] = []) {
    super(message)
  }
}

export async function editorialRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...options,
    cache: "no-store",
    credentials: "same-origin",
    headers: { Accept: "application/json", ...(options.body ? { "Content-Type": "application/json" } : {}), ...options.headers },
  })
  let data: Record<string, unknown>
  try {
    data = await response.json()
  } catch {
    throw new EditorialRequestError("Respons layanan tidak dapat dibaca.", response.status)
  }
  if (!response.ok) {
    throw new EditorialRequestError(
      typeof data.error === "string" ? data.error : "Permintaan belum berhasil.",
      response.status,
      Array.isArray(data.issues) ? data.issues as ValidationIssue[] : [],
    )
  }
  return data as T
}

export function localDateTime(iso: string | null): string {
  if (!iso) return "Belum dijadwalkan"
  return new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })
}
