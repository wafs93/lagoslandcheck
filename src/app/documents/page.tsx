'use client'

import { useRef, useState } from 'react'
import Footer from '@/components/Footer'
import MapView from '@/components/MapView'
import SiteNav from '@/components/SiteNav'
import type { DocumentResult } from '@/lib/documents'
import { fontBody, fontDisplay, fontMono, theme } from '@/lib/theme'

const MAX_FILES = 6
const LEVEL = {
  warning: { label: 'Check this', color: '#A8452F', bg: '#FBEFEB' },
  match: { label: 'Matches', color: '#2F7350', bg: '#EEF6F1' },
  note: { label: 'Note', color: '#5A594E', bg: '#FAF7EE' },
}

/** Phone photos are far larger than needed. 2200px keeps small print readable. */
async function shrink(file: File): Promise<File> {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) return file
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const scale = Math.min(1, 2200 / Math.max(img.naturalWidth, img.naturalHeight))
    if (scale === 1 && file.size < 600_000) return file
    const c = document.createElement('canvas')
    c.width = Math.round(img.naturalWidth * scale)
    c.height = Math.round(img.naturalHeight * scale)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.78))
    return blob ? new File([blob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }) : file
  } catch {
    throw new Error(`We cannot open "${file.name}". Save it as a JPG or PDF and try again.`)
  } finally { URL.revokeObjectURL(url) }
}

function Shape({ ring }: { ring: { x: number; y: number }[] }) {
  const xs = ring.map(p => p.x), ys = ring.map(p => p.y)
  const minX = Math.min(...xs), maxY = Math.max(...ys)
  const size = Math.max(Math.max(...xs) - minX, maxY - Math.min(...ys)) || 1
  const pts = ring.map(p => `${10 + ((p.x - minX) / size) * 180},${10 + ((maxY - p.y) / size) * 180}`).join(' ')
  return (
    <figure style={{ textAlign: 'center' }}>
      <svg viewBox="0 0 200 200" width="180" height="180" role="img" aria-label="Shape of the plot, north at the top">
        <polygon points={pts} fill={`${theme.gold}33`} stroke={theme.inkGreen} strokeWidth="2" strokeLinejoin="round" />
      </svg>
      <figcaption style={{ fontSize: 13, color: theme.inkSoft }}>Plot shape from the plan, north at the top. Compare it with the drawing.</figcaption>
    </figure>
  )
}

export default function DocumentsPage() {
  const [files, setFiles] = useState<File[]>([])
  const [seller, setSeller] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<DocumentResult | null>(null)
  const picker = useRef<HTMLInputElement>(null)

  const add = (list: FileList | null) => {
    if (!list) return
    setError('')
    const next = [...files, ...Array.from(list)]
    if (next.length > MAX_FILES) setError(`You can check up to ${MAX_FILES} files at once. We kept the first ${MAX_FILES}.`)
    setFiles(next.slice(0, MAX_FILES))
    if (picker.current) picker.current.value = ''
  }

  const run = async () => {
    if (!files.length || busy) return
    setBusy(true)
    setError('')
    try {
      const form = new FormData()
      let total = 0
      for (const f of files) { const s = await shrink(f); total += s.size; form.append('files', s) }
      if (total > 4_200_000) throw new Error('Those files are too large together. Try fewer files, or photos instead of a PDF.')
      form.append('seller', seller)
      const res = await fetch('/api/documents', { method: 'POST', body: form })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.documents) throw new Error(data?.error || 'We could not read the documents just now. Please try again.')
      setResult(data)
      window.scrollTo({ top: 0 })
    } catch (err) {
      setError(err instanceof Error && err.message !== 'Failed to fetch' ? err.message : 'We could not connect. Check your internet and try again.')
    }
    setBusy(false)
  }

  const warnings = result?.findings.filter(f => f.level === 'warning').length || 0
  const h2 = { fontFamily: fontDisplay, fontSize: 19, fontWeight: 600, color: theme.ink, marginBottom: 10 } as const

  return (
    <div style={{ fontFamily: fontBody, background: theme.paper, minHeight: '100vh' }}>
      <SiteNav />
      <main style={{ maxWidth: 680, margin: '0 auto', padding: '2rem 1rem 3rem' }}>
        {!result && (
          <div className="appear">
            <h1 style={{ fontFamily: fontDisplay, fontSize: 'clamp(26px,5vw,36px)', fontWeight: 600, color: theme.ink, lineHeight: 1.2, marginBottom: 10 }}>Check the land papers</h1>
            <p style={{ fontSize: 15, color: theme.inkSoft, lineHeight: 1.7, marginBottom: '1.5rem' }}>
              Add photos or PDFs of the survey plan, C of O, deed or receipt. We read them, compare the names, sizes and plan numbers, test the boundary figures, and put the plan on the map. Free for now.
            </p>
            <form className="card" style={{ padding: '1.25rem' }} onSubmit={e => { e.preventDefault(); run() }}>
              <input ref={picker} id="files" type="file" accept="image/*,application/pdf" multiple onChange={e => add(e.target.files)} disabled={busy} style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} />
              <label htmlFor="files" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (!busy) add(e.dataTransfer.files) }}
                style={{ display: 'block', border: `2px dashed ${theme.gold}`, borderRadius: 8, background: '#FAF7EE', padding: '1.75rem 1rem', textAlign: 'center', cursor: 'pointer' }}>
                <strong style={{ display: 'block', fontSize: 16, color: theme.ink, marginBottom: 4 }}>{files.length ? 'Add another page' : 'Choose photos or PDFs'}</strong>
                <span style={{ fontSize: 14, color: theme.inkSoft }}>Up to {MAX_FILES}. Get the whole page in, flat and well lit.</span>
              </label>
              {files.length > 0 && (
                <ul style={{ listStyle: 'none', marginTop: 12 }}>
                  {files.map((f, i) => (
                    <li key={`${f.name}-${i}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '8px 0', borderTop: i ? '1px solid rgba(23,27,20,0.08)' : 'none', fontSize: 14 }}>
                      <span style={{ overflowWrap: 'anywhere' }}>{f.name}</span>
                      <button type="button" disabled={busy} onClick={() => setFiles(files.filter((_, n) => n !== i))} aria-label={`Remove ${f.name}`} style={{ border: 'none', background: 'none', color: '#9B3F2B', fontSize: 14, cursor: 'pointer', padding: 6, fontFamily: fontBody }}>Remove</button>
                    </li>
                  ))}
                </ul>
              )}
              <label htmlFor="seller" style={{ display: 'block', fontSize: 14, fontWeight: 600, color: theme.ink, margin: '16px 0 6px' }}>Seller's name (optional)</label>
              <input id="seller" value={seller} onChange={e => setSeller(e.target.value)} maxLength={150} disabled={busy} style={{ width: '100%', border: '1.5px solid rgba(23,27,20,0.2)', borderRadius: 8, padding: '12px 14px', fontSize: 16, fontFamily: fontBody, background: '#FAF7EE' }} />
              {error && <p role="alert" style={{ marginTop: 12, fontSize: 14, color: '#9B3F2B', lineHeight: 1.6 }}>{error}</p>}
              <button type="submit" disabled={busy || !files.length} style={{ marginTop: 16, width: '100%', padding: '15px 0', borderRadius: 8, border: 'none', background: files.length ? theme.inkGreen : 'rgba(23,27,20,0.14)', color: files.length ? '#fff' : theme.inkSoft, fontSize: 16, fontWeight: 700, cursor: busy ? 'progress' : 'pointer', fontFamily: fontBody }}>
                <span aria-live="polite">{busy ? 'Reading your documents. Keep this page open.' : 'Check these documents'}</span>
              </button>
              <p style={{ fontSize: 13, color: theme.inkSoft, lineHeight: 1.6, marginTop: 12 }}>
                We do not save your files. They are sent to OpenAI to be read, as our <a href="/privacy" style={{ color: theme.inkGreen }}>privacy policy</a> explains.
              </p>
            </form>
          </div>
        )}

        {result && (
          <div className="appear">
            <section className="card" style={{ padding: '1.5rem', marginBottom: '1rem', borderLeft: `4px solid ${warnings ? '#A8452F' : theme.gold}` }}>
              <h1 style={{ fontFamily: fontDisplay, fontSize: 24, fontWeight: 600, color: theme.ink, marginBottom: 6 }}>{warnings ? `${warnings} thing${warnings === 1 ? '' : 's'} to question` : 'No mismatch found'}</h1>
              <p style={{ fontSize: 15, color: theme.inkSoft, lineHeight: 1.65 }}>
                This compares the papers with each other. It cannot tell you whether they are genuine. Only the Lagos Land Registry and the Surveyor General's office can confirm that.
              </p>
            </section>

            <section className="card" style={{ padding: '1.25rem', marginBottom: '1rem' }}>
              <h2 style={h2}>What we found</h2>
              {result.findings.length === 0 && <p style={{ fontSize: 14, color: theme.inkSoft, lineHeight: 1.6 }}>There was not enough to compare. Add more of the papers and run it again.</p>}
              {result.findings.map((f, i) => (
                <div key={i} style={{ padding: '12px 14px', background: LEVEL[f.level].bg, borderRadius: 6, marginBottom: 8 }}>
                  <p style={{ fontSize: 12, fontFamily: fontMono, fontWeight: 600, color: LEVEL[f.level].color, marginBottom: 2 }}>{LEVEL[f.level].label}</p>
                  <h3 style={{ fontSize: 15, fontWeight: 700, color: theme.ink }}>{f.title}</h3>
                  <p style={{ fontSize: 14, color: theme.ink, lineHeight: 1.6, marginTop: 2, overflowWrap: 'anywhere' }}>{f.detail}</p>
                </div>
              ))}
            </section>

            {result.location && (
              <>
                <MapView lat={result.location.lat} lng={result.location.lng} />
                <section className="card" style={{ padding: '1.25rem', marginBottom: '1rem' }}>
                  <h2 style={h2}>Is this the land you were shown?</h2>
                  <p style={{ fontSize: 14, color: theme.inkSoft, lineHeight: 1.65, marginBottom: 12 }}>The pin is {result.location.beacon}, read from the survey plan. If it is somewhere else, check our reading of the coordinates below before you question the seller.</p>
                  <a href={`/report?lat=${result.location.lat.toFixed(6)}&lng=${result.location.lng.toFixed(6)}`} style={{ display: 'block', textAlign: 'center', padding: '14px 0', background: theme.gold, color: theme.inkGreenDeep, borderRadius: 8, fontWeight: 700, fontSize: 15, textDecoration: 'none' }}>Run the land check on this spot</a>
                </section>
              </>
            )}

            {result.shape && <section className="card" style={{ padding: '1.25rem', marginBottom: '1rem' }}><Shape ring={result.shape} /></section>}

            <section className="card" style={{ padding: '1.25rem', marginBottom: '1rem' }}>
              <h2 style={h2}>What we read</h2>
              <p style={{ fontSize: 14, color: theme.inkSoft, lineHeight: 1.6, marginBottom: 10 }}>AI can misread a digit. Compare these with the paper.</p>
              {result.documents.map((d, i) => (
                <div key={i} style={{ padding: '12px 0', borderTop: '1px solid rgba(23,27,20,0.1)' }}>
                  <h3 style={{ fontSize: 15, fontWeight: 700, color: theme.ink, marginBottom: 6 }}>{d.name}</h3>
                  <dl>
                    {d.facts.map(([k, v]) => (
                      <div key={k} style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: 10, fontSize: 14, padding: '3px 0', lineHeight: 1.55 }}>
                        <dt style={{ color: theme.inkSoft }}>{k}</dt><dd style={{ color: theme.ink, overflowWrap: 'anywhere' }}>{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </section>

            {result.missing.length > 0 && (
              <section className="card" style={{ padding: '1.25rem', marginBottom: '1rem' }}>
                <h2 style={h2}>Papers you have not added</h2>
                <ul style={{ paddingLeft: 20, fontSize: 14, color: theme.ink, lineHeight: 1.8 }}>{result.missing.map(m => <li key={m}>{m}</li>)}</ul>
              </section>
            )}

            <button type="button" onClick={() => { setResult(null); setFiles([]); setSeller('') }} style={{ width: '100%', padding: '14px 0', borderRadius: 8, border: `1.5px solid ${theme.inkGreen}`, background: 'transparent', color: theme.inkGreen, fontSize: 15, fontWeight: 600, cursor: 'pointer', fontFamily: fontBody }}>Check other documents</button>
          </div>
        )}
      </main>
      <Footer />
    </div>
  )
}
