import { redirect } from "next/navigation"
import { getSession } from "@/lib/auth"
import { ContentHeader } from "@/components/content/content-header"
import { ReadingLibrary } from "@/components/reading/reading-library"

export const dynamic = "force-dynamic"

export default async function LibraryPage() {
  const session = await getSession()
  if (!session) redirect("/login")
  return <div className="min-h-screen bg-background"><ContentHeader user={session} title="Perpustakaan saya" /><ReadingLibrary /></div>
}
