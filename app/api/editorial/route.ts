import { NextResponse, type NextRequest } from "next/server"
import { editorialCsv } from "@/lib/editorial/domain"
import { commandBody, editorialResponse } from "@/lib/editorial/http"
import { addItem, listItems } from "@/lib/editorial/repository"

export const runtime = "nodejs"

export async function GET(request: NextRequest) {
  return editorialResponse(async (actor) => {
    const params = request.nextUrl.searchParams
    const items = await listItems(actor, {
      state: params.get("state") ?? "",
      kind: params.get("kind") ?? "",
      search: params.get("search") ?? "",
      mine: params.get("mine") === "1",
    })
    if (params.get("format") === "csv") {
      return new NextResponse(editorialCsv(items), {
        headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="editorial.csv"' },
      })
    }
    return NextResponse.json({ actor, items, limit: 200 })
  })
}

export async function POST(request: NextRequest) {
  return editorialResponse(async (actor) => {
    const item = await addItem(actor, await commandBody(request))
    return NextResponse.json({ item }, { status: 201 })
  })
}
