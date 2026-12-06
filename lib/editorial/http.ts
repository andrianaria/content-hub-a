import { NextResponse, type NextRequest } from "next/server"
import { getSession } from "../auth"
import { EditorialError, type EditorialActor } from "./domain"
import { loadActor } from "./repository"
import { sameOriginRequest } from "./origin"

export async function editorialResponse(
  operation: (actor: EditorialActor) => Promise<NextResponse>,
): Promise<NextResponse> {
  try {
    const session = await getSession()
    if (!session) throw new EditorialError("unauthenticated", "Masuk terlebih dahulu.")
    const response = await operation(await loadActor(session.id))
    response.headers.set("Cache-Control", "no-store")
    return response
  } catch (error) {
    if (error instanceof EditorialError) {
      const statuses = { invalid: 422, forbidden: 403, missing: 404, conflict: 409, unauthenticated: 401 }
      return NextResponse.json({ error: error.message, code: error.code, issues: error.issues }, {
        status: statuses[error.code], headers: { "Cache-Control": "no-store" },
      })
    }
    return NextResponse.json({ error: "Layanan belum tersedia. Periksa konfigurasi database." }, {
      status: 503, headers: { "Cache-Control": "no-store" },
    })
  }
}

export async function commandBody(request: NextRequest): Promise<unknown> {
  if (!sameOriginRequest(request.headers, request.url)) {
    throw new EditorialError("forbidden", "Permintaan harus berasal dari aplikasi ini.")
  }
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new EditorialError("invalid", "Gunakan format JSON.")
  }
  const reader = request.body?.getReader()
  if (!reader) throw new EditorialError("invalid", "Data permintaan diperlukan.")
  const chunks: Uint8Array[] = []
  let size = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > 128_000) {
      await reader.cancel()
      throw new EditorialError("invalid", "Permintaan terlalu besar.")
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes))
  } catch {
    throw new EditorialError("invalid", "JSON tidak valid.")
  }
}
