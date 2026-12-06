"use client"

import { useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { editorialRequest } from "@/components/editorial/client"
import type { ContentKind } from "@/lib/editorial/domain"

export function SaveContent({ kind, contentId }: { kind: ContentKind; contentId: number }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState(false)
  return (
    <div className="my-4 flex flex-wrap items-center gap-3">
      <Button type="button" variant="outline" disabled={busy} onClick={async () => {
        setBusy(true)
        setError(false)
        try {
          const result = await editorialRequest<{ created: boolean }>("/api/reading", {
            method: "POST", body: JSON.stringify({ kind, contentId, collectionId: null }),
          })
          setMessage(result.created ? "Disimpan ke perpustakaan Anda." : "Konten sudah tersimpan; catatan Anda dipertahankan.")
        } catch (failure) {
          setError(true)
          setMessage(failure instanceof Error ? failure.message : "Konten belum dapat disimpan.")
        } finally {
          setBusy(false)
        }
      }}>{busy ? "Menyimpan…" : "Simpan untuk dibaca nanti"}</Button>
      <Link href="/library" className="text-sm underline">Buka perpustakaan saya</Link>
      <span className={`text-sm ${error ? "text-destructive" : "text-muted-foreground"}`} role={error ? "alert" : "status"}>{message}</span>
    </div>
  )
}
