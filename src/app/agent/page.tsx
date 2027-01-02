'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Footer from '@/components/Footer'
import SiteNav from '@/components/SiteNav'
import { fontBody, fontDisplay, fontMono, theme } from '@/lib/theme'

const CHECKS = [
  ['Buildings, water and road access', 'Automated'],
  ['Gazette and government acquisition', 'Automated, selected areas'],
  ['Flood and drainage risk', 'Automated, selected areas'],
  ['Fraud zones and Omo Onile', 'Automated, selected areas'],
  ['Court litigation', 'By hand, Verified Report'],
  ['Land Use Charge', 'By hand, Verified Report'],
]

export default function AgentPage() {
  const router = useRouter()
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const running = useRef(false)

  const run = async () => {
    if (!input.trim() || running.current) return
    running.current = true
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.checks) throw new Error(data?.error || 'The check could not run. Please try again.')
      try { sessionStorage.setItem('llc_preview', JSON.stringify(data)) } catch { /* the report page runs it again */ }
      router.push(`/report?lat=${data.lat}&lng=${data.lng}`)
    } catch (err) {
      setError(err instanceof Error && err.message !== 'Failed to fetch' ? err.message : 'We could not connect. Check your internet and try again.')
      setBusy(false)
      running.current = false
    }
  }

  // Coming back with the browser's Back button should not leave the page stuck.
  useEffect(() => {
    const reset = () => { running.current = false; setBusy(false) }
    window.addEventListener('pageshow', reset)
    return () => window.removeEventListener('pageshow', reset)
  }, [])

  return (
    <div style={{ fontFamily: fontBody, background: theme.paper, minHeight: '100vh' }}>
      <SiteNav />
      <main style={{ maxWidth: 580, margin: '0 auto', padding: '2rem 1rem 3rem' }} className="appear">
        <h1 style={{ fontFamily: fontDisplay, fontSize: 'clamp(26px,5vw,36px)', fontWeight: 600, color: theme.ink, lineHeight: 1.2, marginBottom: 10, textAlign: 'center' }}>
          Where is the land you want to check?
        </h1>
        <p style={{ fontSize: 15, color: theme.inkSoft, lineHeight: 1.7, textAlign: 'center', marginBottom: '1.5rem' }}>
          A Google Maps link or coordinates give the best result. An address only gets us to the street or area.
        </p>

        <form className="card" style={{ padding: '1.25rem', marginBottom: '1rem' }} onSubmit={e => { e.preventDefault(); run() }}>
          <label htmlFor="location" style={{ display: 'block', fontSize: 13, fontWeight: 600, color: theme.ink, marginBottom: 6 }}>Location</label>
          <textarea id="location" value={input} onChange={e => setInput(e.target.value)} disabled={busy} rows={3} maxLength={1500}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); run() } }}
            placeholder="6.4698, 3.5721 or Thomas Estate, Ajah"
            style={{ width: '100%', border: '1.5px solid rgba(23,27,20,0.2)', borderRadius: 8, padding: '12px 14px', fontSize: 16, fontFamily: fontBody, color: theme.ink, background: '#FAF7EE', lineHeight: 1.6, resize: 'vertical', display: 'block' }} />
          {error && <p role="alert" style={{ marginTop: 10, fontSize: 14, color: '#9B3F2B', lineHeight: 1.6 }}>{error}</p>}
          <button type="submit" disabled={busy || !input.trim()}
            style={{ marginTop: 14, width: '100%', padding: '15px 0', background: input.trim() ? theme.inkGreen : 'rgba(23,27,20,0.14)', border: 'none', borderRadius: 8, fontSize: 16, fontWeight: 700, color: input.trim() ? '#fff' : theme.inkSoft, cursor: busy ? 'progress' : input.trim() ? 'pointer' : 'not-allowed', fontFamily: fontBody, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
            {busy && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" style={{ animation: 'spin 1s linear infinite' }} aria-hidden="true"><path d="M12 2a10 10 0 0 1 10 10" /></svg>}
            <span aria-live="polite">{busy ? 'Checking this spot' : 'Check this land'}</span>
          </button>
        </form>

        <a href="/documents" className="card" style={{ display: 'block', padding: '1.1rem 1.25rem', marginBottom: '1rem', textDecoration: 'none', borderColor: theme.gold }}>
          <strong style={{ display: 'block', fontSize: 15, color: theme.ink, marginBottom: 3 }}>Have a survey plan, C of O or deed?</strong>
          <span style={{ fontSize: 14, color: theme.inkSoft, lineHeight: 1.6 }}>Upload photos and we will compare them and find the land from the plan. Free for now.</span>
        </a>

        <div className="card" style={{ padding: '1.25rem' }}>
          <h2 style={{ fontFamily: fontDisplay, fontSize: 18, fontWeight: 600, color: theme.ink, marginBottom: 8 }}>What we check</h2>
          {CHECKS.map(([name, how]) => (
            <div key={name} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '9px 0', borderTop: '1px solid rgba(23,27,20,0.08)' }}>
              <span style={{ fontSize: 14, color: theme.ink }}>{name}</span>
              <span style={{ fontSize: 12, color: theme.inkSoft, fontFamily: fontMono, textAlign: 'right' }}>{how}</span>
            </div>
          ))}
          <p style={{ fontSize: 13, color: theme.inkSoft, lineHeight: 1.6, marginTop: 10 }}>
            Our records do not cover all of Lagos. Where we have none, the report says "No data". It never counts that as a pass.
          </p>
        </div>
      </main>
      <Footer />
    </div>
  )
}
