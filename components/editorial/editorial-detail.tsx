"use client"

import { useEffect, useId, useState } from "react"
import {
  availableActions, canEdit, readiness, stateLabels, reviewCheckLabels,
  type DraftContent, type EditorialAction, type EditorialActor, type EditorialEvent, type EditorialItem, type ReviewChecks,
} from "@/lib/editorial/domain"
import { EditorialRequestError, editorialRequest, localDateTime } from "./client"
import { EditorialHistory } from "./editorial-history"

interface DetailResponse {
  item: EditorialItem
  actor: EditorialActor
  history: EditorialEvent[]
}

interface Props {
  id: string
  onChanged: (item: EditorialItem) => void
  onDirty: (dirty: boolean) => void
}

function contentOf(item: EditorialItem): DraftContent {
  const { kind, title, summary, body, videoUrl, thumbnail, tags, premium } = item
  return { kind, title, summary, body, videoUrl, thumbnail, tags, premium }
}

export function EditorialDetail({ id, onChanged, onDirty }: Props) {
  const prefix = useId()
  const [data, setData] = useState<DetailResponse | null>(null)
  const [form, setForm] = useState<DraftContent | null>(null)
  const [tags, setTags] = useState("")
  const [note, setNote] = useState("")
  const [schedule, setSchedule] = useState("")
  const [pending, setPending] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const [conflict, setConflict] = useState(false)
  const [reload, setReload] = useState(0)
  const [reviewChecks, setReviewChecks] = useState<ReviewChecks>({ accuracy: false, rights: false, accessibility: false })
  const editable = !!data && canEdit(data.actor, data.item)
  const dirty = !!data && !!form && JSON.stringify(contentOf(data.item)) !== JSON.stringify({
    ...form, tags: tags.split(",").map((tag) => tag.trim().toLowerCase()).filter(Boolean),
  })

  useEffect(() => {
    onDirty(dirty)
    return () => onDirty(false)
  }, [dirty, onDirty])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError("")
    editorialRequest<DetailResponse>(`/api/editorial/${id}`, { signal: controller.signal })
      .then((payload) => {
        if (controller.signal.aborted) return
        setData(payload)
        setForm(contentOf(payload.item))
        setTags(payload.item.tags.join(", "))
        setReviewChecks({ accuracy: false, rights: false, accessibility: false })
        setNote("")
        setSchedule("")
        setConflict(false)
      })
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [id, reload])

  async function act(action: EditorialAction) {
    if (!data || !form) return
    setPending(true)
    setError("")
    setMessage("")
    try {
      let scheduledAt: string | null = null
      if (action === "schedule") {
        const date = new Date(schedule)
        if (!schedule || !Number.isFinite(date.getTime())) throw new Error("Pilih tanggal dan waktu penerbitan.")
        scheduledAt = date.toISOString()
      }
      const payload = await editorialRequest<DetailResponse>(`/api/editorial/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          action, revision: data.item.revision, note, scheduledAt, reviewChecks,
          content: { ...form, tags: tags.split(",").map((tag) => tag.trim()).filter(Boolean) },
        }),
      })
      setData(payload)
      setForm(contentOf(payload.item))
      setTags(payload.item.tags.join(", "))
      setNote("")
      setReviewChecks({ accuracy: false, rights: false, accessibility: false })
      setMessage(`Perubahan tersimpan pada revisi ${payload.item.revision}.`)
      setConflict(false)
      onChanged(payload.item)
    } catch (failure) {
      if (failure instanceof EditorialRequestError) {
        setConflict(failure.status === 409)
        setError([failure.message, ...failure.issues.map((issue) => issue.message)].join(" "))
      } else {
        setError(failure instanceof Error ? failure.message : "Perubahan belum tersimpan.")
      }
    } finally {
      setPending(false)
    }
  }

  function update<K extends keyof DraftContent>(field: K, value: DraftContent[K]) {
    setForm((previous) => previous ? { ...previous, [field]: value } : previous)
  }

  if (loading) return <section className="editorial-panel" aria-busy="true">Memuat detail konten…</section>
  if (!data || !form) return <section className="editorial-panel"><p role="alert">{error || "Konten tidak tersedia."}</p></section>
  const actions = availableActions(data.actor, data.item)
  const issues = readiness({ ...form, tags: tags.split(",").map((tag) => tag.trim()).filter(Boolean) })
  const publicPath = data.item.publicId ? `/${data.item.kind === "article" ? "articles" : "videos"}/${data.item.publicId}` : null

  return (
    <section className="editorial-panel" aria-labelledby={`${prefix}-title`} aria-busy={pending}>
      <header className="editorial-section-heading">
        <div>
          <span className={`editorial-state state-${data.item.state}`}>{stateLabels[data.item.state]}</span>
          <h2 id={`${prefix}-title`}>{data.item.title}</h2>
          <p className="editorial-muted">Revisi {data.item.revision} · Pemilik {data.item.ownerId}</p>
        </div>
        {publicPath ? <a href={publicPath}>Lihat versi katalog</a> : null}
      </header>
      {error ? <p className="editorial-error" role="alert">{error}</p> : null}
      {message ? <p className="editorial-success" role="status">{message}</p> : null}
      {conflict ? (
        <div className="editorial-notice">
          <p>Isian lokal Anda masih ada. Salin perubahan yang ingin dipertahankan sebelum memuat versi server.</p>
          <button type="button" disabled={pending} onClick={() => {
            if (!dirty || window.confirm("Buang isian lokal dan muat versi terbaru?")) setReload((count) => count + 1)
          }}>Muat versi server</button>
        </div>
      ) : null}
      {dirty ? <p className="editorial-notice" role="status">Ada perubahan yang belum disimpan. Simpan sebelum mengubah status.</p> : null}
      {data.item.lastNote ? <blockquote>{data.item.lastNote}</blockquote> : null}
      <form onSubmit={(event) => { event.preventDefault(); void act("save") }}>
        <fieldset disabled={!editable || pending || conflict} className="editorial-fields">
          <legend>Isi {form.kind === "article" ? "artikel" : "video"}</legend>
          <label>Judul<input value={form.title} maxLength={180} required onChange={(event) => update("title", event.target.value)} /></label>
          <label>Ringkasan<textarea value={form.summary} maxLength={600} rows={3} onChange={(event) => update("summary", event.target.value)} /></label>
          {form.kind === "article" ? (
            <label>Isi artikel<textarea className="editorial-body" value={form.body} maxLength={60_000} rows={14} onChange={(event) => update("body", event.target.value)} /></label>
          ) : (
            <label>URL video YouTube / Vimeo<input type="url" value={form.videoUrl} maxLength={1_000} onChange={(event) => update("videoUrl", event.target.value)} /></label>
          )}
          <div className="editorial-form-grid">
            <label>Tag, dipisahkan koma<input value={tags} maxLength={264} onChange={(event) => setTags(event.target.value)} /></label>
            <label>Path gambar lokal<input value={form.thumbnail} maxLength={240} placeholder="/illustrations/article.svg" onChange={(event) => update("thumbnail", event.target.value)} /></label>
          </div>
          <label className="editorial-check"><input type="checkbox" checked={form.premium} onChange={(event) => update("premium", event.target.checked)} />Konten premium</label>
          {actions.includes("save") ? <button type="submit" disabled={!dirty}>Simpan draft</button> : null}
        </fieldset>
      </form>
      <section className="editorial-readiness" aria-label="Kesiapan konten">
        <h3>Kesiapan sebelum review</h3>
        {issues.length ? <ul>{issues.map((issue) => <li key={issue.field}>{issue.message}</li>)}</ul> : <p>Judul, ringkasan, tag, dan isi sudah memenuhi pemeriksaan dasar.</p>}
        <p className="editorial-muted">Pemeriksaan ini belum menilai akurasi, hak cipta, atau kualitas editorial.</p>
      </section>
      <section className="editorial-workflow" aria-label="Tindakan editorial">
        <h3>Review dan penerbitan</h3>
        {actions.includes("approve") ? <fieldset disabled={pending} className="editorial-fields">
          <legend>Pemeriksaan editor sebelum persetujuan</legend>
          {(Object.keys(reviewCheckLabels) as Array<keyof ReviewChecks>).map((key) => (
            <label className="editorial-check" key={key}><input type="checkbox" checked={reviewChecks[key]}
              onChange={(event) => setReviewChecks((checks) => ({ ...checks, [key]: event.target.checked }))} />{reviewCheckLabels[key]}</label>
          ))}
        </fieldset> : null}
        {data.item.reviewerId ? <p className="editorial-muted">Persetujuan terakhir oleh {data.item.reviewerId}; tiga pemeriksaan tercatat pada riwayat.</p> : null}
        <label>Catatan tindakan<textarea value={note} maxLength={1_000} rows={2} disabled={pending} onChange={(event) => setNote(event.target.value)} /></label>
        {actions.includes("schedule") ? <label>Jadwal waktu lokal<input type="datetime-local" value={schedule} disabled={pending} onChange={(event) => setSchedule(event.target.value)} /></label> : null}
        {data.item.scheduledAt ? <p>Jadwal: {localDateTime(data.item.scheduledAt)} · UTC {data.item.scheduledAt}</p> : null}
        <div className="editorial-actions">
          {([
            ["submit", "Ajukan review"], ["approve", "Setujui konten"], ["request_changes", "Minta revisi"],
            ["schedule", "Jadwalkan"], ["cancel_schedule", "Batalkan jadwal"], ["publish", "Terbitkan"],
            ["reopen", "Buka draft revisi"], ["archive", "Arsipkan"],
          ] as Array<[EditorialAction, string]>).filter(([action]) => actions.includes(action)).map(([action, label]) => (
            <button key={action} type="button" className={action === "archive" ? "editorial-secondary" : ""}
              disabled={pending || dirty || conflict || (action === "approve" && !Object.values(reviewChecks).every(Boolean)) || (action === "publish" && !!data.item.scheduledAt && Date.parse(data.item.scheduledAt) > Date.now())}
              onClick={() => {
                if (action !== "archive" || window.confirm("Arsipkan konten dan sembunyikan versi katalog yang sudah terbit?")) void act(action)
              }}>{label}</button>
          ))}
        </div>
        {data.actor.id === data.item.ownerId && data.item.state === "in_review" ? <p>Review perlu dilakukan oleh akun editor lain.</p> : null}
        <p className="editorial-muted">Jadwal diproses lewat tombol antrean terbit. Aplikasi ini belum menjalankan penerbitan otomatis di latar belakang.</p>
      </section>
      <EditorialHistory events={data.history} />
    </section>
  )
}
