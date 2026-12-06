"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { filterReading, readingStats, type ReadingCollection, type ReadingEntry } from "@/lib/reading/domain"
import { editorialRequest, localDateTime } from "@/components/editorial/client"
import "@/components/editorial/editorial.css"

interface LibraryData {
  entries: ReadingEntry[]
  collections: ReadingCollection[]
  limit: number
}

function ReadingNoteEditor({ entry, collections, onSaved, removed, onDirty, onBusy, onReload, reloading, remoteRevision }: {
  entry: ReadingEntry
  collections: ReadingCollection[]
  onSaved: (entry: ReadingEntry) => void
  onBusy: (value: boolean) => void
  onReload: () => void
  reloading: boolean
  remoteRevision?: number
  removed: (id: string) => void
  onDirty: (value: boolean) => void
}) {
  const [note, setNote] = useState(entry.note)
  const [position, setPosition] = useState(entry.position)
  const [progress, setProgress] = useState(String(entry.progress))
  const [collectionId, setCollectionId] = useState(entry.collectionId ?? "")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const dirty = note !== entry.note || position !== entry.position || progress === "" || Number(progress) !== entry.progress || collectionId !== (entry.collectionId ?? "")
  useEffect(() => { onDirty(dirty); return () => onDirty(false) }, [dirty, onDirty])

  function change(update: () => void) {
    onDirty(true)
    update()
  }

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    onBusy(true)
    setError("")
    try {
      const response = await editorialRequest<{ id: string; entry: ReadingEntry }>("/api/reading", {
        method: "PATCH", body: JSON.stringify({ id: entry.id, revision: entry.revision, note, position, progress: Number(progress), collectionId }),
      })
      onSaved(response.entry)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Catatan belum tersimpan.")
    } finally {
      setBusy(false)
      onBusy(false)
    }
  }

  async function remove() {
    if (!window.confirm("Hapus bookmark beserta progres dan catatan pribadi ini?")) return
    setBusy(true)
    onBusy(true)
    setError("")
    try {
      await editorialRequest("/api/reading", { method: "DELETE", body: JSON.stringify({ id: entry.id, revision: entry.revision }) })
      removed(entry.id)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Bookmark belum dihapus.")
    } finally {
      setBusy(false)
      onBusy(false)
    }
  }

  return (
    <section className="editorial-panel" aria-busy={busy || reloading}>
      <header className="editorial-section-heading">
        <div><h2>{entry.title}</h2><p className="editorial-muted">Revisi catatan {entry.revision} · {localDateTime(entry.updatedAt)}</p></div>
        {entry.available ? <Link href={`/${entry.kind === "article" ? "articles" : "videos"}/${entry.contentId}`}>Buka konten</Link> : null}
      </header>
      {!entry.available ? <p className="editorial-notice">Konten tidak lagi tersedia di katalog. Catatan pribadi Anda tetap ada.</p> : null}
      {error ? <p role="alert" className="editorial-error">{error} Isian lokal dipertahankan; salin catatan sebelum memuat ulang.</p> : null}
      {remoteRevision !== undefined && remoteRevision !== entry.revision ? <p className="editorial-notice">Versi terbaru tersedia. Isian ini tetap memakai revisi {entry.revision}; muat ulang sebelum melanjutkan perubahan dari versi terbaru.</p> : null}
      {dirty ? <p className="editorial-notice">Perubahan belum disimpan.</p> : null}
      <form className="editorial-fields" onSubmit={(event) => void save(event)}>
        <fieldset disabled={busy || reloading} className="editorial-fields">
          <legend>Catatan pribadi</legend>
          <label>Koleksi<select value={collectionId} onChange={(event) => change(() => setCollectionId(event.target.value))}>
            <option value="">Tanpa koleksi</option>
            {collections.filter((item) => !item.archived || item.id === collectionId).map((item) => (
              <option key={item.id} value={item.id} disabled={item.archived && item.id !== entry.collectionId}>{item.name}{item.archived ? " (diarsipkan)" : ""}</option>
            ))}
          </select></label>
          <label>Progres yang dilaporkan sendiri, 0–100%<input type="number" min={0} max={100} step={1} required value={progress}
            onChange={(event) => change(() => setProgress(event.target.value))} /></label>
          <p className="editorial-muted">Progres diisi manual dan tidak mengukur waktu menonton atau pemahaman.</p>
          <label>Penanda posisi<input maxLength={140} value={position} placeholder="Misalnya: bagian 3 atau menit 12:30" onChange={(event) => change(() => setPosition(event.target.value))} /></label>
          <label>Catatan<textarea maxLength={4_000} rows={10} value={note} onChange={(event) => change(() => setNote(event.target.value))} /></label>
          <p className="editorial-muted">Catatan hanya tersedia pada akun Anda. Ekspor CSV akan menyertakan isinya.</p>
          <div className="editorial-actions">
            <button type="submit" disabled={!dirty}>Simpan catatan</button>
            <button type="button" className="editorial-secondary" onClick={() => change(() => setProgress("100"))}>Tandai selesai</button>
            <button type="button" className="editorial-secondary" onClick={onReload}>Muat ulang catatan</button>
            <button type="button" className="editorial-secondary" onClick={() => void remove()}>Hapus bookmark</button>
          </div>
        </fieldset>
      </form>
    </section>
  )
}

function CollectionEditor({ collection, onSaved, onDirty, onBusy, onReload, reloading, remoteRevision }: {
  collection: ReadingCollection | null
  onSaved: (collection: ReadingCollection) => void
  onDirty: (value: boolean) => void
  onBusy: (value: boolean) => void
  onReload: () => void
  reloading: boolean
  remoteRevision?: number
}) {
  const [name, setName] = useState(collection?.name ?? "")
  const [description, setDescription] = useState(collection?.description ?? "")
  const [archived, setArchived] = useState(collection?.archived ?? false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const dirty = name !== (collection?.name ?? "") || description !== (collection?.description ?? "") || archived !== (collection?.archived ?? false)
  useEffect(() => { onDirty(dirty); return () => onDirty(false) }, [dirty, onDirty])

  function change(update: () => void) {
    onDirty(true)
    update()
  }

  return (
    <form className="editorial-fields" aria-busy={busy || reloading} onSubmit={async (event) => {
      event.preventDefault()
      setBusy(true)
      onBusy(true)
      setError("")
      try {
        const response = await editorialRequest<{ collection: ReadingCollection }>("/api/reading", {
          method: collection ? "PATCH" : "POST",
          body: JSON.stringify({
            action: collection ? "update_collection" : "create_collection",
            ...(collection ? { id: collection.id, revision: collection.revision } : {}),
            name, description, archived,
          }),
        })
        onSaved(response.collection)
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "Koleksi belum tersimpan.")
      } finally {
        setBusy(false)
        onBusy(false)
      }
    }}>
      <fieldset className="editorial-fields" disabled={busy || reloading}>
        <legend>{collection ? `Kelola koleksi · ${collection.count} bookmark · revisi ${collection.revision}` : "Koleksi baru"}</legend>
        <label>Nama<input minLength={2} maxLength={60} required value={name} onChange={(event) => change(() => setName(event.target.value))} /></label>
        <label>Deskripsi<textarea rows={2} maxLength={240} value={description} onChange={(event) => change(() => setDescription(event.target.value))} /></label>
        {collection ? <label className="editorial-check"><input type="checkbox" checked={archived} onChange={(event) => change(() => setArchived(event.target.checked))} />Arsipkan koleksi</label> : null}
        <p className="editorial-muted">Koleksi yang diarsipkan tidak menerima pemindahan bookmark baru; catatan lama tetap dapat dibaca dan diedit.</p>
        <div className="editorial-actions">
          <button type="submit" disabled={!dirty}>{collection ? "Simpan koleksi" : "Buat koleksi"}</button>
          <button type="button" className="editorial-secondary" onClick={onReload}>{collection ? "Muat ulang koleksi" : "Kosongkan isian"}</button>
        </div>
      </fieldset>
      {dirty ? <p className="editorial-notice">Perubahan koleksi belum disimpan.</p> : null}
      {remoteRevision !== undefined && remoteRevision !== collection?.revision ? <p className="editorial-notice">Koleksi telah berubah di tempat lain. Isian lokal dipertahankan sampai Anda memuat ulang.</p> : null}
      {error ? <p className="editorial-error" role="alert">{error} Isian lokal dipertahankan.</p> : null}
    </form>
  )
}

export function ReadingLibrary() {
  const [data, setData] = useState<LibraryData>({ entries: [], collections: [], limit: 500 })
  const [current, setCurrent] = useState<ReadingEntry | null>(null)
  const [collection, setCollection] = useState<ReadingCollection | null>(null)
  const [noteVersion, setNoteVersion] = useState(0)
  const [collectionVersion, setCollectionVersion] = useState(0)
  const [search, setSearch] = useState("")
  const [state, setState] = useState("")
  const [collectionFilter, setCollectionFilter] = useState("")
  const [noteBusy, setNoteBusy] = useState(false)
  const [collectionBusy, setCollectionBusy] = useState(false)
  const [reloading, setReloading] = useState<"note" | "collection" | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const [reload, setReload] = useState(0)
  const noteDirty = useRef(false)
  const collectionDirty = useRef(false)
  const noteBusyRef = useRef(false)
  const collectionBusyRef = useRef(false)
  const requestSequence = useRef(0)
  const explicitReload = useRef<AbortController | null>(null)
  const refresh = useCallback(() => setReload((value) => value + 1), [])
  const reportNoteDirty = useCallback((value: boolean) => { noteDirty.current = value }, [])
  const reportCollectionDirty = useCallback((value: boolean) => { collectionDirty.current = value }, [])
  const reportNoteBusy = useCallback((value: boolean) => { noteBusyRef.current = value; setNoteBusy(value) }, [])
  const reportCollectionBusy = useCallback((value: boolean) => { collectionBusyRef.current = value; setCollectionBusy(value) }, [])

  useEffect(() => {
    const controller = new AbortController()
    const sequence = ++requestSequence.current
    setLoading(true)
    editorialRequest<LibraryData>("/api/reading", { signal: controller.signal })
      .then((payload) => {
        if (!controller.signal.aborted && sequence === requestSequence.current) {
          setData(payload)
          setError("")
        }
      })
      .catch((failure: Error) => {
        if (!controller.signal.aborted && sequence === requestSequence.current) setError(failure.message)
      })
      .finally(() => {
        if (!controller.signal.aborted && sequence === requestSequence.current) setLoading(false)
      })
    return () => controller.abort()
  }, [reload])
  useEffect(() => () => explicitReload.current?.abort(), [])

  const savedNote = useCallback((entry: ReadingEntry) => {
    ++requestSequence.current
    noteDirty.current = false
    setCurrent(entry)
    setNoteVersion((value) => value + 1)
    setData((previous) => ({ ...previous, entries: previous.entries.map((item) => item.id === entry.id ? entry : item) }))
    setMessage("Catatan tersimpan.")
    setError("")
    refresh()
  }, [refresh])
  const savedCollection = useCallback((saved: ReadingCollection) => {
    ++requestSequence.current
    collectionDirty.current = false
    setCollection(saved)
    setCollectionVersion((value) => value + 1)
    setData((previous) => ({
      ...previous,
      collections: previous.collections.some((item) => item.id === saved.id)
        ? previous.collections.map((item) => item.id === saved.id ? saved : item)
        : [...previous.collections, saved],
    }))
    setMessage("Koleksi tersimpan.")
    setError("")
    refresh()
  }, [refresh])
  const removedNote = useCallback((id: string) => {
    ++requestSequence.current
    noteDirty.current = false
    setCurrent((previous) => previous?.id === id ? null : previous)
    setData((previous) => ({ ...previous, entries: previous.entries.filter((entry) => entry.id !== id) }))
    setMessage("Bookmark dihapus.")
    refresh()
  }, [refresh])

  async function reloadEditor(target: "note" | "collection") {
    if (explicitReload.current || noteBusyRef.current || collectionBusyRef.current) return
    const dirty = target === "note" ? noteDirty.current : collectionDirty.current
    if (dirty && !window.confirm("Muat ulang dan buang isian yang belum disimpan?")) return
    if (target === "collection" && !collection) {
      collectionDirty.current = false
      setCollectionVersion((value) => value + 1)
      setMessage("")
      return
    }
    const controller = new AbortController()
    explicitReload.current = controller
    ++requestSequence.current
    setReloading(target)
    setError("")
    setMessage("")
    try {
      const payload = await editorialRequest<LibraryData>("/api/reading", { signal: controller.signal })
      if (controller.signal.aborted) return
      setData(payload)
      if (target === "note") {
        const latest = payload.entries.find((entry) => entry.id === current?.id)
        if (!latest) throw new Error("Bookmark tidak ada pada daftar terbaru. Isian lokal tetap tersedia; salin catatan sebelum meninggalkan halaman.")
        noteDirty.current = false
        setCurrent(latest)
        setNoteVersion((value) => value + 1)
      } else {
        const latest = payload.collections.find((item) => item.id === collection?.id)
        if (!latest) throw new Error("Koleksi tidak tersedia lagi. Isian lokal dipertahankan.")
        collectionDirty.current = false
        setCollection(latest)
        setCollectionVersion((value) => value + 1)
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Belum dapat memuat ulang.")
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false)
        setReloading(null)
      }
      explicitReload.current = null
    }
  }

  const filtered = filterReading(data.entries, search, state, collectionFilter)
  const stats = readingStats(data.entries)
  const latestNote = data.entries.find((entry) => entry.id === current?.id)
  const latestCollection = data.collections.find((item) => item.id === collection?.id)

  return (
    <main className="editorial-shell">
      <header className="editorial-heading">
        <div><p className="editorial-eyebrow">CONTENT HUB / READING</p><h1>Perpustakaan saya</h1><p>Kelompokkan bacaan, simpan posisi, dan lanjutkan catatan pribadi.</p></div>
        <a className="editorial-link-button" href="/api/reading?format=csv">Ekspor semua catatan CSV</a>
      </header>
      {error ? <p role="alert" className="editorial-error">{error}</p> : null}
      {message ? <p role="status" className="editorial-success">{message}</p> : null}
      <section className="editorial-metrics" aria-label="Ringkasan perpustakaan">
        <div><span>Bookmark</span><strong>{stats.total}</strong></div>
        <div><span>Belum dimulai</span><strong>{stats.unread}</strong></div>
        <div><span>Dalam proses</span><strong>{stats.started}</strong></div>
        <div><span>Selesai</span><strong>{stats.complete}</strong></div>
      </section>
      <p className="editorial-muted">Maksimum {data.limit} bookmark terbaru ditampilkan. Tambahkan bookmark dari halaman artikel atau video.</p>
      <div className="editorial-layout">
        <aside className="editorial-sidebar">
          <section className="editorial-panel editorial-fields">
            <h2>Koleksi pribadi</h2>
            <label>Pilih koleksi yang dikelola<select value={collection?.id ?? ""} disabled={collectionBusy || !!reloading} onChange={(event) => {
              if (collectionBusyRef.current || explicitReload.current) return
              const next = data.collections.find((item) => item.id === event.target.value) ?? null
              if (next?.id === collection?.id) return
              if (collectionDirty.current && !window.confirm("Pindah koleksi dan buang isian yang belum disimpan?")) return
              collectionDirty.current = false
              setCollection(next)
              setCollectionVersion((value) => value + 1)
              setMessage("")
            }}>
              <option value="">Buat koleksi baru</option>
              {data.collections.map((item) => <option key={item.id} value={item.id}>{item.name}{item.archived ? " (arsip)" : ""}</option>)}
            </select></label>
            <CollectionEditor key={`${collection?.id ?? "new"}:${collectionVersion}`} collection={collection} onSaved={savedCollection}
              onDirty={reportCollectionDirty} onBusy={reportCollectionBusy} onReload={() => void reloadEditor("collection")}
              reloading={!!reloading} remoteRevision={latestCollection?.revision} />
          </section>
          <section className="editorial-panel editorial-fields" aria-busy={loading}>
            <h2>Bookmark</h2>
            <label>Cari judul atau catatan<input value={search} maxLength={120} onChange={(event) => setSearch(event.target.value)} /></label>
            <label>Koleksi<select value={collectionFilter} onChange={(event) => setCollectionFilter(event.target.value)}>
              <option value="">Semua koleksi</option><option value="none">Tanpa koleksi</option>
              {data.collections.map((item) => <option key={item.id} value={item.id}>{item.name}{item.archived ? " (arsip)" : ""}</option>)}
            </select></label>
            <label>Status baca<select value={state} onChange={(event) => setState(event.target.value)}>
              <option value="">Semua progres</option><option value="unread">Belum dimulai</option><option value="started">Dalam proses</option><option value="complete">Selesai</option>
            </select></label>
            {loading ? <p role="status">Memuat perpustakaan…</p> : null}
            {!loading && !filtered.length ? <p>Belum ada bookmark pada filter ini. <Link href="/articles">Cari artikel</Link>.</p> : null}
            <ul className="editorial-item-list">
              {filtered.map((entry) => <li key={entry.id}><button type="button" className={current?.id === entry.id ? "selected" : ""} aria-pressed={current?.id === entry.id} disabled={noteBusy || !!reloading} onClick={() => {
                if (current?.id === entry.id || noteBusyRef.current || explicitReload.current) return
                if (noteDirty.current && !window.confirm("Pindah bookmark dan buang isian yang belum disimpan?")) return
                noteDirty.current = false
                setCurrent(entry)
                setNoteVersion((value) => value + 1)
                setMessage("")
              }}><strong>{entry.title}</strong><span>{entry.progress}% · {entry.collectionName ?? "Tanpa koleksi"}</span><span>{entry.kind === "article" ? "Artikel" : "Video"}{entry.premium ? " · premium" : ""}</span></button></li>)}
            </ul>
          </section>
        </aside>
        {current ? <ReadingNoteEditor key={`${current.id}:${noteVersion}`} entry={current} collections={data.collections} onSaved={savedNote}
          onDirty={reportNoteDirty} onBusy={reportNoteBusy} removed={removedNote} reloading={!!reloading}
          onReload={() => void reloadEditor("note")} remoteRevision={latestNote?.revision} /> : <section className="editorial-panel editorial-empty"><h2>Ruang untuk catatan Anda</h2><p>Pilih bookmark atau simpan artikel dan video dari katalog. Konten premium tetap mengikuti aturan membership saat dibuka.</p><Link href="/articles">Jelajahi artikel</Link></section>}
      </div>
    </main>
  )
}
