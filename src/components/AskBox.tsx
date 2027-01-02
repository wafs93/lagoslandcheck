'use client'

import { useState } from 'react'
import { fontBody, theme } from '@/lib/theme'

export default function AskBox({ context }: { context: string }) {
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [log, setLog] = useState<{ q: string; a: string }[]>([])

  const send = async (q: string) => {
    if (!q.trim() || busy) return
    setBusy(true)
    setInput('')
    let a = 'We could not connect. Please try again.'
    try {
      const res = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'chat', input: q, context }),
      })
      const data = await res.json()
      a = data.text || data.error || a
    } catch { /* keep the message above */ }
    setLog(prev => [...prev, { q, a }])
    setBusy(false)
  }

  return (
    <section className="card" style={{ padding: '1.25rem', marginBottom: '1rem' }}>
      <h2 style={{ fontSize: 15, fontWeight: 700, color: theme.ink, marginBottom: 8 }}>Ask about this result</h2>
      <div aria-live="polite">
        {log.map((m, i) => (
          <div key={i} style={{ marginBottom: 12, fontSize: 14, lineHeight: 1.65 }}>
            <p style={{ fontWeight: 600, color: theme.ink }}>{m.q}</p>
            <p style={{ color: theme.inkSoft, whiteSpace: 'pre-wrap' }}>{m.a}</p>
          </div>
        ))}
        {busy && <p style={{ fontSize: 14, color: theme.inkSoft, marginBottom: 10 }}>Thinking…</p>}
      </div>
      {log.length === 0 && !busy && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
          {['What does "No data" mean for me?', 'What should I ask my lawyer?'].map(q => (
            <button key={q} type="button" onClick={() => send(q)} style={{ fontSize: 13, padding: '9px 13px', borderRadius: 16, border: '1px solid rgba(23,27,20,0.2)', background: '#FAF7EE', color: theme.ink, cursor: 'pointer', fontFamily: fontBody }}>{q}</button>
          ))}
        </div>
      )}
      <form onSubmit={e => { e.preventDefault(); send(input) }} style={{ display: 'flex', gap: 8 }}>
        <input aria-label="Your question" value={input} onChange={e => setInput(e.target.value)} maxLength={500} placeholder="Type a question"
          style={{ flex: 1, minWidth: 0, padding: '11px 12px', border: '1px solid rgba(23,27,20,0.2)', borderRadius: 8, fontSize: 16, fontFamily: fontBody }} />
        <button type="submit" disabled={busy || !input.trim()} style={{ padding: '0 18px', borderRadius: 8, border: 'none', background: theme.inkGreen, color: '#fff', fontWeight: 600, fontSize: 14, cursor: 'pointer', opacity: busy || !input.trim() ? 0.5 : 1, fontFamily: fontBody }}>Ask</button>
      </form>
    </section>
  )
}
