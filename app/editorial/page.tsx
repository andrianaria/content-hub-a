import { redirect } from "next/navigation"
import { getSession } from "@/lib/auth"
import { ContentHeader } from "@/components/content/content-header"
import { EditorialBoard } from "@/components/editorial/editorial-board"

export const dynamic = "force-dynamic"

export default async function EditorialPage() {
  const session = await getSession()
  if (!session) redirect("/login")
  return (
    <div className="min-h-screen bg-background">
      <ContentHeader user={session} title="Studio editorial" />
      <EditorialBoard />
    </div>
  )
}
