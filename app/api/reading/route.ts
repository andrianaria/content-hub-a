import { NextResponse, type NextRequest } from "next/server"
import { record } from "@/lib/editorial/domain"
import { commandBody, editorialResponse } from "@/lib/editorial/http"
import { readingCsv } from "@/lib/reading/domain"
import { addBookmark, createCollection, listCollections, listReading, removeBookmark, updateCollection, updateReading } from "@/lib/reading/repository"

export const runtime = "nodejs"

export async function GET(request: NextRequest) {
  return editorialResponse(async (actor) => {
    const exporting = request.nextUrl.searchParams.get("format") === "csv"
    const [entries, collections] = await Promise.all([listReading(actor.id, null, exporting), listCollections(actor.id)])
    if (exporting) {
      return new NextResponse(readingCsv(entries), {
        headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="reading-library.csv"' },
      })
    }
    return NextResponse.json({ entries, collections, limit: 500 })
  })
}

export async function POST(request: NextRequest) {
  return editorialResponse(async (actor) => {
    const input = record(await commandBody(request))
    if (input.action === "create_collection") {
      return NextResponse.json({ collection: await createCollection(actor.id, input) }, { status: 201 })
    }
    return NextResponse.json(await addBookmark(actor.id, input), { status: 201 })
  })
}

export async function PATCH(request: NextRequest) {
  return editorialResponse(async (actor) => {
    const input = record(await commandBody(request))
    const id = typeof input.id === "string" ? input.id : ""
    if (input.action === "update_collection") {
      return NextResponse.json({ collection: await updateCollection(actor.id, id, input) })
    }
    return NextResponse.json(await updateReading(actor.id, id, input))
  })
}

export async function DELETE(request: NextRequest) {
  return editorialResponse(async (actor) => {
    const input = record(await commandBody(request))
    return NextResponse.json(await removeBookmark(actor.id, String(input.id ?? ""), input.revision as number))
  })
}
