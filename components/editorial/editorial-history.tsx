"use client"

import { compareSnapshots, stateLabels, type EditorialEvent } from "@/lib/editorial/domain"
import { localDateTime } from "./client"

const actionLabels: Record<string, string> = {
  create: "Draft dibuat", save: "Konten disimpan", submit: "Diajukan untuk review",
  request_changes: "Revisi diminta", approve: "Disetujui", schedule: "Penerbitan dijadwalkan",
  cancel_schedule: "Jadwal dibatalkan", publish: "Konten diterbitkan", archive: "Konten diarsipkan", reopen: "Draft dibuka kembali",
}

const fieldLabels: Record<string, string> = {
  title: "Judul", summary: "Ringkasan", body: "Isi", videoUrl: "URL video", thumbnail: "Gambar", tags: "Tag", premium: "Premium",
}

export function EditorialHistory({ events }: { events: EditorialEvent[] }) {
  return (
    <section className="editorial-history" aria-labelledby="history-heading">
      <h3 id="history-heading">Riwayat dan perbandingan revisi</h3>
      <p>Setiap penyimpanan dan perubahan status tercatat bersama ID pelaku dan snapshot kontennya.</p>
      {!events.length ? <p>Belum ada riwayat.</p> : (
        <ol>
          {events.map((event, index) => {
            const previous = events[index + 1]
            const changes = previous ? compareSnapshots(previous.snapshot, event.snapshot) : []
            return (
              <li key={event.id}>
                <div className="editorial-row">
                  <strong>Revisi {event.revision} · {actionLabels[event.action] ?? event.action}</strong>
                  <time dateTime={event.createdAt}>{localDateTime(event.createdAt)}</time>
                </div>
                <p className="editorial-muted">Pelaku: {event.actorId} · {stateLabels[event.snapshot.state]}</p>
                {event.note ? <blockquote>{event.note}</blockquote> : null}
                {changes.length ? (
                  <details>
                    <summary>{changes.length} bagian berubah</summary>
                    {changes.map((change) => (
                      <div key={change.field} className="editorial-diff">
                        <h4>{fieldLabels[change.field] ?? change.field}</h4>
                        <div><span>Sebelumnya</span><pre>{change.before.slice(0, 1_200) || "(kosong)"}</pre></div>
                        <div><span>Sesudahnya</span><pre>{change.after.slice(0, 1_200) || "(kosong)"}</pre></div>
                      </div>
                    ))}
                    <p className="editorial-muted">Pratinjau tiap nilai dibatasi 1.200 karakter. Snapshot tetap tersimpan di database.</p>
                  </details>
                ) : <p className="editorial-muted">{previous ? "Tidak ada perubahan isi pada langkah ini." : "Snapshot pertama."}</p>}
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
