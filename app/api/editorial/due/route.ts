import { NextResponse, type NextRequest } from "next/server"
import { commandBody, editorialResponse } from "@/lib/editorial/http"
import { dueItems, publishDue } from "@/lib/editorial/repository"

export const runtime = "nodejs"

export async function GET() {
  return editorialResponse(async (actor) => NextResponse.json({ items: await dueItems(actor) }))
}

export async function POST(request: NextRequest) {
  return editorialResponse(async (actor) => {
    await commandBody(request)
    return NextResponse.json({ results: await publishDue(actor) })
  })
}
