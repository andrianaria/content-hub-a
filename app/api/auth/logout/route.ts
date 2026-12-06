import { NextResponse, type NextRequest } from "next/server"
import { destroySession } from "@/lib/auth"

export async function POST(request: NextRequest) {
  try {
    await destroySession()
    if (request.headers.get("accept")?.includes("application/json")) {
      return NextResponse.json({ message: "Logout berhasil" }, { headers: { "Cache-Control": "no-store" } })
    }
    return new NextResponse(null, { status: 303, headers: { Location: "/login", "Cache-Control": "no-store" } })
  } catch (error) {
    
    return NextResponse.json({ error: "Terjadi kesalahan server" }, { status: 500 })
  }
}
