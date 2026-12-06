import { NextResponse, type NextRequest } from "next/server"
import { commandBody, editorialResponse } from "@/lib/editorial/http"
import { changeItem, getHistory, getItem } from "@/lib/editorial/repository"

type Context = { params: Promise<{ id: string }> }
export const runtime = "nodejs"

export async function GET(_request: NextRequest, context: Context) {
  return editorialResponse(async (actor) => {
    const { id } = await context.params
    const [item, history] = await Promise.all([getItem(actor, id), getHistory(actor, id)])
    return NextResponse.json({ item, history, actor })
  })
}

export async function PATCH(request: NextRequest, context: Context) {
  return editorialResponse(async (actor) => {
    const { id } = await context.params
    const item = await changeItem(actor, id, await commandBody(request))
    return NextResponse.json({ item, history: await getHistory(actor, id), actor })
  })
}
