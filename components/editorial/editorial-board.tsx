"use client"

import { useCallback, useEffect, useState } from "react"
import { editorialStates, editorialSummary, stateLabels, type ContentKind, type EditorialActor, type EditorialItem } from "@/lib/editorial/domain"
import { editorialRequest, localDateTime } from "./client"
import { EditorialDetail } from "./editorial-detail"
import "./editorial.css"

interface BoardResponse {
  actor: EditorialActor
  items: EditorialItem[]
  limit: number
}

export function EditorialBoard() {
  const [data, setData] = useState<BoardResponse | null>(null)
  const [search, setSearch] = useState("")
  const [state, setState] = useState("")
  const [kind, setKind] = useState("")
  const [mine, setMine] = useState(false)
  const [applied, setApplied] = useState("")
  const [selected, setSelected] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [title, setTitle] = useState("")
  const [newKind, setNewKind] = useState<ContentKind>("article")
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [reload, setReload] = useState(0)

  const changed = useCallback(() => setReload((value) => value + 1), [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError("")
    editorialRequest<BoardResponse>(`/api/editorial?${applied}`, { signal: controller.signal })
      .then((payload) => { if (!controller.signal.aborted) setData(payload) })
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [applied, reload])

  function choose(id: string) {
    if (id === selected) return
    if (!dirty || window.confirm("Pindah konten dan buang isian yang belum disimpan?")) {
      setSelected(id)
      setDirty(false)
    }
  }

  async function create(event: React.FormEvent) {
    event.preventDefault()
    if (dirty && !window.confirm("Buat draft baru dan buang isian yang belum disimpan?")) return
    setBusy(true)
    setError("")
    try {
      const response = await editorialRequest<{ item: EditorialItem }>("/api/editorial", {
        method: "POST",
        body: JSON.stringify({ kind: newKind, title, summary: "", body: "", videoUrl: "", thumbnail: "", tags: [], premium: false }),
      })
      setTitle("")
      setSelected(response.item.id)
      setDirty(false)
      setNotice("Draft dibuat. Lengkapi konten sebelum mengajukan review.")
      changed()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Draft belum dapat dibuat.")
    } finally {
      setBusy(false)
    }
  }

  async function processQueue() {
    setBusy(true)
    setError("")
    try {
      const response = await editorialRequest<{ results: Array<{ id: string; published: boolean; error?: string }> }>("/api/editorial/due", {
        method: "POST", body: "{}",
      })
      const published = response.results.filter((result) => result.published).length
      const failed = response.results.filter((result) => !result.published)
      setNotice(`${published} konten diterbitkan; ${failed.length} belum berhasil. ${failed.map((item) => `${item.id}: ${item.error}`).join(" ")}`)
      changed()
      if (selected && response.results.some((item) => item.id === selected && item.published)) {
        setSelected(null)
        setDirty(false)
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Antrean belum dapat diproses.")
    } finally {
      setBusy(false)
    }
  }

  const summary = editorialSummary(data?.items ?? [])
  return (
    <main className="editorial-shell">
      <header className="editorial-heading">
        <div>
          <p className="editorial-eyebrow">CONTENT HUB / EDITORIAL</p>
          <h1>Studio editorial</h1>
          <p>Siapkan konten, tinjau revisi, dan terbitkan snapshot yang sudah disetujui.</p>
        </div>
        <div className="editorial-actions">
          <a className="editorial-link-button" href={`/api/editorial?${applied}${applied ? "&" : ""}format=csv`}>Ekspor antrean CSV</a>
          {data?.actor.role === "editor" ? (
            <button type="button" disabled={busy || dirty} onClick={() => void processQueue()}>Proses jadwal jatuh tempo</button>
          ) : null}
        </div>
      </header>
      {error ? <p className="editorial-error" role="alert">{error}</p> : null}
      {notice ? <p className="editorial-success" role="status">{notice}</p> : null}
      <section className="editorial-metrics" aria-label="Ringkasan antrean yang ditampilkan">
        <div><span>Konten ditampilkan</span><strong>{summary.total}</strong></div>
        <div><span>Menunggu review</span><strong>{summary.counts.in_review}</strong></div>
        <div><span>Perlu revisi</span><strong>{summary.counts.changes_requested}</strong></div>
        <div><span>Jadwal jatuh tempo</span><strong>{summary.overdue}</strong></div>
      </section>
      <p className="editorial-muted">Ringkasan mengikuti filter dan batas {data?.limit ?? 200} konten terbaru. Peran saat ini: {data?.actor.role ?? "memuat"}.</p>
      <div className="editorial-layout">
        <aside className="editorial-sidebar">
          <section className="editorial-panel">
            <h2>Draft baru</h2>
            <form onSubmit={(event) => void create(event)} className="editorial-fields">
              <label>Jenis<select value={newKind} onChange={(event) => setNewKind(event.target.value as ContentKind)} disabled={busy}>
                <option value="article">Artikel</option><option value="video">Video</option>
              </select></label>
              <label>Judul<input minLength={3} maxLength={180} value={title} required disabled={busy} onChange={(event) => setTitle(event.target.value)} /></label>
              <button type="submit" disabled={busy || !data}>Buat draft</button>
            </form>
          </section>
          <section className="editorial-panel" aria-busy={loading}>
            <h2>Antrean konten</h2>
            <form className="editorial-fields" onSubmit={(event) => {
              event.preventDefault()
              setApplied(new URLSearchParams({ search, state, kind, mine: mine ? "1" : "0" }).toString())
            }}>
              <label>Cari judul, ringkasan, atau tag<input maxLength={120} value={search} onChange={(event) => setSearch(event.target.value)} /></label>
              <div className="editorial-form-grid">
                <label>Status<select value={state} onChange={(event) => setState(event.target.value)}>
                  <option value="">Semua status</option>
                  {editorialStates.map((value) => <option key={value} value={value}>{stateLabels[value]}</option>)}
                </select></label>
                <label>Jenis<select value={kind} onChange={(event) => setKind(event.target.value)}>
                  <option value="">Semua jenis</option><option value="article">Artikel</option><option value="video">Video</option>
                </select></label>
              </div>
              {data?.actor.role === "editor" ? <label className="editorial-check"><input type="checkbox" checked={mine} onChange={(event) => setMine(event.target.checked)} />Milik saya saja</label> : null}
              <button type="submit" className="editorial-secondary" disabled={loading}>Terapkan filter</button>
            </form>
            {loading ? <p role="status">Memuat antrean…</p> : null}
            {!loading && !data?.items.length ? <p>Belum ada konten pada filter ini.</p> : null}
            <ul className="editorial-item-list">
              {(data?.items ?? []).map((item) => (
                <li key={item.id}>
                  <button type="button" className={selected === item.id ? "selected" : ""} aria-pressed={selected === item.id} onClick={() => choose(item.id)}>
                    <span className={`editorial-state state-${item.state}`}>{stateLabels[item.state]}</span>
                    <strong>{item.title}</strong>
                    <span>{item.kind === "article" ? "Artikel" : "Video"} · revisi {item.revision} {item.premium ? "· premium" : ""}</span>
                    <time dateTime={item.updatedAt}>{localDateTime(item.updatedAt)}</time>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </aside>
        {selected ? <EditorialDetail key={selected} id={selected} onChanged={changed} onDirty={setDirty} /> : (
          <section className="editorial-panel editorial-empty">
            <h2>Pilih konten untuk mulai bekerja</h2>
            <p>Buat draft atau pilih salah satu konten dalam antrean. Artikel dan video yang sudah ada di katalog tetap tersedia.</p>
            <p>Penulis mengerjakan draft sendiri; editor dapat meninjau konten penulis lain. Hak akses editor diberikan melalui pengelolaan database lokal.</p>
          </section>
        )}
      </div>
    </main>
  )
}
