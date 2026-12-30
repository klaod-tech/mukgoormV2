import type { ReactNode } from 'react'

export function Card({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="card">
      <h2 className="card-title">{title}</h2>
      {note && <p className="card-note">{note}</p>}
      <div className="card-body">{children}</div>
    </section>
  )
}
