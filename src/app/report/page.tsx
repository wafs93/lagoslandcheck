'use client'

import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import AskBox from '@/components/AskBox'
import Footer from '@/components/Footer'
import MapView from '@/components/MapView'
import SiteNav from '@/components/SiteNav'
import { applyTierVisibility, buildPdfHtml, computeDisplayVerdict, verdictText, ManualStatus } from '@/lib/pdf-template'
import { REPORT_PRICE_KOBO, ReportTier } from '@/lib/payment-signature'
import { fontBody, fontDisplay, fontMono, theme } from '@/lib/theme'
import { CheckResult, ReportPreview } from '@/lib/types'

interface PaidReport { lat: number; lng: number; locationLabel: string; tier: ReportTier; refNo: string; checks: CheckResult[] }
interface Manual {
  manualStatus: ManualStatus
  manualCompletedAt?: string | null
  manualCourtFinding?: string
  manualLucFinding?: string
  manualCourtStatus?: string
  manualLucStatus?: string
}

const PAYSTACK_KEY = process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY || ''
const TEST_MODE = PAYSTACK_KEY.startsWith('pk_test')
const SUPPORT = 'support@lagoslandcheck.com'

const STAMP: Record<string, { label: string; color: string; dashed?: boolean }> = {
  clear: { label: 'CLEAR', color: '#2F7350' },
  caution: { label: 'CAUTION', color: '#A8452F' },
  critical: { label: 'HIGH RISK', color: '#A8452F' },
  not_covered: { label: 'NO DATA', color: theme.inkSoft, dashed: true },
  locked: { label: 'LOCKED', color: theme.inkSoft },
  pending: { label: 'PENDING', color: '#2F6F92', dashed: true },
}
const VERDICT = {
  CLEAR: { color: '#2F7350', stamp: 'NO FLAGS' },
  CAUTION: { color: '#A8452F', stamp: 'CAUTION' },
  CRITICAL: { color: '#A8452F', stamp: 'CRITICAL' },
  PARTIAL: { color: theme.inkSoft, stamp: 'PARTIAL' },
}

const naira = (t: ReportTier) => `₦${(REPORT_PRICE_KOBO[t] / 100).toLocaleString('en-NG')}`
const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)

function loadPaystack(): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if ((window as any).PaystackPop) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://js.paystack.co/v1/inline.js'
    s.onload = () => resolve()
    s.onerror = () => reject(new Error('load'))
    document.head.appendChild(s)
  })
}

function ReportContent() {
  const params = useSearchParams()
  const lat = Number(params.get('lat'))
  const lng = Number(params.get('lng'))
  const urlRef = params.get('paymentRef')
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0

  const [preview, setPreview] = useState<ReportPreview | null>(null)
  const [report, setReport] = useState<PaidReport | null>(null)
  const [manual, setManual] = useState<Manual | null>(null)
  const [paymentRef, setPaymentRef] = useState(urlRef || '')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [tier, setTier] = useState<ReportTier>('instant')
  const [email, setEmail] = useState('')
  const [owner, setOwner] = useState('')
  const [paying, setPaying] = useState(false)
  const started = useRef(false)

  const openPaid = useCallback(async (ref: string, sealed?: string) => {
    setError('')
    setLoading(true)
    try {
      const res = await fetch('/api/payment/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentRef: ref, lat, lng, sealed }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) throw new Error(data.error)
      setReport(data.report)
      // A refresh or a bookmark now opens the paid report again.
      window.history.replaceState(null, '', `/report?lat=${lat}&lng=${lng}&paymentRef=${encodeURIComponent(ref)}`)
      if (data.report.tier === 'verified') {
        const st = await fetch(`/api/report-status?paymentRef=${encodeURIComponent(ref)}&lat=${lat}&lng=${lng}`).then(r => r.json()).catch(() => null)
        setManual(st?.success ? st : { manualStatus: 'pending' })
      }
    } catch (err) {
      const message = err instanceof Error && err.message && err.message !== 'Failed to fetch' ? err.message : 'We could not connect to open your report.'
      setError(`${message} Your payment reference is ${ref}.`)
    }
    setLoading(false)
  }, [lat, lng])

  const loadPreview = useCallback(async () => {
    setError('')
    setLoading(true)
    try {
      const saved = JSON.parse(sessionStorage.getItem('llc_preview') || 'null')
      if (saved?.sealed && saved.lat === lat && saved.lng === lng) { setPreview(saved); setLoading(false); return }
    } catch { /* fetch it again */ }
    try {
      const res = await fetch('/api/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lat, lng }),
      })
      const data = await res.json()
      if (!res.ok || !data.checks) throw new Error(data.error)
      setPreview(data)
    } catch (err) {
      setError(err instanceof Error && err.message && err.message !== 'Failed to fetch' ? err.message : 'We could not load this report. Please try again.')
    }
    setLoading(false)
  }, [lat, lng])

  useEffect(() => {
    if (started.current) return
    started.current = true
    if (!hasCoords) setLoading(false)
    else if (urlRef) openPaid(urlRef)
    else loadPreview()
  }, [hasCoords, urlRef, openPaid, loadPreview])

  const pay = async () => {
    if (!preview || paying || !validEmail(email)) return
    setError('')
    setPaying(true)
    try {
      await loadPaystack()
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const handler = (window as any).PaystackPop.setup({
        key: PAYSTACK_KEY,
        email,
        amount: REPORT_PRICE_KOBO[chosen],
        currency: 'NGN',
        ref: `llc_${crypto.randomUUID().replace(/-/g, '')}`,
        metadata: { lat: preview.lat, lng: preview.lng, label: preview.location_label, owner: chosen === 'verified' ? owner : '' },
        // Paystack rejects async callbacks, so this stays a plain function.
        callback: (r: { reference: string }) => { setPaying(false); setPaymentRef(r.reference); void openPaid(r.reference, preview.sealed) },
        onClose: () => setPaying(false),
      })
      handler.openIframe()
    } catch {
      setPaying(false)
      setError('The payment window could not open. Check your internet and try again.')
    }
  }

  const printPdf = () => {
    if (!report) return
    const win = window.open('', '_blank')
    if (!win) { setError('Your browser blocked the PDF window. Allow popups for this site and try again.'); return }
    win.document.write(buildPdfHtml({
      checks: report.checks, overall: '', lat: report.lat, lng: report.lng, locationLabel: report.locationLabel,
      refNo: report.refNo, tier: report.tier, ...manual,
    }))
    win.document.close()
    setTimeout(() => { try { win.focus(); win.print() } catch { /* window closed */ } }, 1500)
  }

  const label = report?.locationLabel || preview?.location_label || (hasCoords ? `${lat.toFixed(5)}, ${lng.toFixed(5)}` : '')
  const verdict = report ? computeDisplayVerdict(report.checks, report.tier, manual || undefined) : null
  const text = verdict && report ? verdictText(verdict, report.checks) : null
  const checks = report ? applyTierVisibility(report.checks, { tier: report.tier, ...manual }) : (preview?.checks || [])
  const instantHasNothing = preview?.covered === 0
  const chosen: ReportTier = instantHasNothing ? 'verified' : tier
  useEffect(() => { if (instantHasNothing) setTier('verified') }, [instantHasNothing])

  return (
    <div style={{ fontFamily: fontBody, background: theme.paper, minHeight: '100vh' }}>
      <SiteNav note={report?.refNo || preview?.reportId} />
      <main style={{ maxWidth: 700, margin: '0 auto', padding: '1.5rem 1rem 3rem' }}>
        {loading && <p role="status" style={{ textAlign: 'center', padding: '5rem 0', color: theme.inkSoft, fontSize: 15 }}>{paymentRef ? 'Opening your report…' : 'Checking this spot…'}</p>}

        {!loading && !hasCoords && (
          <div className="card" style={{ padding: '1.5rem' }}>
            <h1 style={{ fontSize: 18, marginBottom: 6 }}>No location to show</h1>
            <p style={{ fontSize: 14, color: theme.inkSoft, lineHeight: 1.6 }}><a href="/agent" style={{ color: theme.inkGreen, fontWeight: 600 }}>Check a piece of land</a> to get a report.</p>
          </div>
        )}

        {error && (
          <div role="alert" className="card" style={{ padding: '1rem 1.15rem', marginBottom: '1rem', borderColor: '#C25B45', background: '#FBEFEB' }}>
            <p style={{ fontSize: 14, color: '#7E3322', lineHeight: 1.6 }}>{error}</p>
            {hasCoords && !report && (paymentRef || !preview) && (
              <button type="button" onClick={() => paymentRef ? openPaid(paymentRef, preview?.sealed) : loadPreview()} style={{ marginTop: 10, padding: '9px 16px', borderRadius: 6, border: 'none', background: theme.inkGreen, color: '#fff', fontWeight: 600, fontSize: 14, cursor: 'pointer' }}>Try again</button>
            )}
          </div>
        )}

        {!loading && (preview || report) && (
          <>
            <header className="appear" style={{ marginBottom: '1rem' }}>
              <h1 style={{ fontFamily: fontDisplay, fontSize: 'clamp(20px,4vw,28px)', fontWeight: 600, color: theme.ink, lineHeight: 1.25, overflowWrap: 'anywhere' }}>{label}</h1>
              <p style={{ fontSize: 13, fontFamily: fontMono, color: theme.inkSoft, marginTop: 6 }}>{lat.toFixed(5)}, {lng.toFixed(5)}</p>
            </header>

            {preview && !report && preview.confidence !== 'high' && (
              <div className="card" style={{ padding: '0.9rem 1.1rem', marginBottom: '1rem', borderColor: theme.gold, background: '#FBF5E6' }}>
                <p style={{ fontSize: 14, color: theme.ink, lineHeight: 1.6 }}>
                  <strong>This is the area, not the exact plot.</strong> Check the pin below. If it is off, <a href="/agent" style={{ color: theme.inkGreen, fontWeight: 600 }}>start again with coordinates</a> before you pay.
                </p>
              </div>
            )}

            {verdict && text && (
              <section className="appear card" style={{ marginBottom: '1rem', padding: '1.5rem', display: 'flex', gap: 20, alignItems: 'center', flexWrap: 'wrap' }}>
                <div aria-hidden="true" style={{ width: 100, height: 100, borderRadius: '50%', border: `3px solid ${VERDICT[verdict.level].color}`, color: VERDICT[verdict.level].color, display: 'flex', alignItems: 'center', justifyContent: 'center', transform: 'rotate(-8deg)', fontFamily: fontMono, fontWeight: 700, fontSize: 14, flexShrink: 0 }}>{VERDICT[verdict.level].stamp}</div>
                <div style={{ flex: 1, minWidth: 220 }}>
                  <h2 style={{ fontFamily: fontDisplay, fontSize: 22, fontWeight: 600, color: theme.ink, marginBottom: 6 }}>{text.title}</h2>
                  <p style={{ fontSize: 14, color: theme.inkSoft, lineHeight: 1.6 }}>{text.sub}</p>
                </div>
              </section>
            )}

            {preview && !report && (
              <section className="appear card" style={{ marginBottom: '1rem', padding: '1.25rem 1.5rem' }}>
                <h2 style={{ fontFamily: fontDisplay, fontSize: 19, fontWeight: 600, color: theme.ink, marginBottom: 6 }}>
                  {preview.covered === 0 ? 'We hold no data for this spot' : preview.concerns > 0 ? `${preview.concerns} warning${preview.concerns === 1 ? '' : 's'} found` : 'No warnings in the data we hold'}
                </h2>
                <p style={{ fontSize: 14, color: theme.inkSoft, lineHeight: 1.6 }}>
                  {preview.covered === 0
                    ? 'An Instant Report would have nothing to tell you, so we are not selling one here. The Verified Report still covers court and Land Use Charge checks.'
                    : `We hold data for ${preview.covered} of the 4 automated checks here. Anything marked "No data" is still an open question.`}
                </p>
              </section>
            )}

            <MapView lat={lat} lng={lng} />

            <section className="appear card" style={{ marginBottom: '1rem' }}>
              <h2 style={{ padding: '13px 18px', borderBottom: '1px solid rgba(23,27,20,0.1)', fontSize: 15, fontWeight: 700, color: theme.ink }}>What we checked</h2>
              {checks.map((c, i) => {
                const stamp = STAMP[c.status] || STAMP.not_covered
                const byHand = c.id === 'litigation' || c.id === 'luc'
                return (
                  <div key={c.id} style={{ padding: '15px 18px', borderTop: i ? '1px solid rgba(23,27,20,0.08)' : 'none' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                      <h3 style={{ fontSize: 15, fontWeight: 600, color: theme.ink }}>{c.name}</h3>
                      <span style={{ padding: '3px 9px', borderRadius: 3, border: `1.5px ${stamp.dashed ? 'dashed' : 'solid'} ${stamp.color}`, color: stamp.color, fontFamily: fontMono, fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap' }}>{byHand && c.status === 'locked' ? 'BY HAND' : stamp.label}</span>
                    </div>
                    <p style={{ fontSize: 14, color: theme.ink, lineHeight: 1.6, marginTop: 4 }}>
                      {byHand && c.status === 'locked' ? 'Included in the Verified Report.' : c.summary || 'We have a result. Unlock the report to read it.'}
                    </p>
                    {c.details && <p style={{ fontSize: 13, color: theme.inkSoft, lineHeight: 1.7, marginTop: 4 }}>{c.details}</p>}
                  </div>
                )
              })}
            </section>

            {preview && !report && !paymentRef && (
              <section className="appear card" style={{ background: theme.inkGreen, border: 'none', padding: '1.5rem', marginBottom: '1rem', color: '#fff' }}>
                <h2 style={{ fontFamily: fontDisplay, fontSize: 22, fontWeight: 600, marginBottom: 12 }}>Get the full report</h2>
                {TEST_MODE && <p style={{ fontSize: 13, background: 'rgba(199,166,92,0.2)', border: `1px solid ${theme.gold}`, borderRadius: 4, padding: '9px 12px', marginBottom: 12, lineHeight: 1.5 }}>Payments are in test mode, so no real money is taken yet.</p>}
                <div role="radiogroup" aria-label="Report type" className="two-col" style={{ marginBottom: 14 }}>
                  {([
                    ['instant', 'Instant Report', 'The automated findings in full, as a page and a PDF.'],
                    ['verified', 'Verified Report', 'Everything in Instant, plus court and Land Use Charge checks by hand in 24 to 48 hours.'],
                  ] as const).filter(([t]) => !(t === 'instant' && instantHasNothing)).map(([t, name, what]) => (
                    <button key={t} type="button" role="radio" aria-checked={chosen === t} onClick={() => setTier(t)}
                      style={{ textAlign: 'left', padding: '12px 13px', borderRadius: 6, border: `1.5px solid ${chosen === t ? theme.gold : 'rgba(255,255,255,0.25)'}`, background: chosen === t ? `${theme.gold}29` : 'rgba(255,255,255,0.06)', color: '#fff', cursor: 'pointer', fontFamily: fontBody }}>
                      <span style={{ display: 'block', fontSize: 14, fontWeight: 700 }}>{name}</span>
                      <span style={{ display: 'block', fontFamily: fontDisplay, fontSize: 21, fontWeight: 700, margin: '3px 0' }}>{naira(t)}</span>
                      <span style={{ display: 'block', fontSize: 13, color: 'rgba(255,255,255,0.8)', lineHeight: 1.5 }}>{what}</span>
                    </button>
                  ))}
                </div>
                <form onSubmit={e => { e.preventDefault(); pay() }}>
                  {chosen === 'verified' && (
                    <>
                      <label htmlFor="owner" style={{ display: 'block', fontSize: 13, marginBottom: 5 }}>Name of the owner or seller (court searches are done by name)</label>
                      <input id="owner" value={owner} onChange={e => setOwner(e.target.value)} maxLength={150} required style={{ width: '100%', padding: '12px 14px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.35)', background: 'rgba(255,255,255,0.1)', color: '#fff', fontSize: 16, marginBottom: 12, fontFamily: fontBody }} />
                    </>
                  )}
                  <label htmlFor="email" style={{ display: 'block', fontSize: 13, marginBottom: 5 }}>Email for your report</label>
                  <input id="email" type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" style={{ width: '100%', padding: '12px 14px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.35)', background: 'rgba(255,255,255,0.1)', color: '#fff', fontSize: 16, marginBottom: 12, fontFamily: fontBody }} />
                  <button type="submit" disabled={paying || !validEmail(email) || !PAYSTACK_KEY} style={{ width: '100%', padding: '15px 0', background: theme.gold, border: 'none', borderRadius: 6, fontSize: 16, fontWeight: 700, color: theme.inkGreenDeep, cursor: 'pointer', opacity: paying || !validEmail(email) || !PAYSTACK_KEY ? 0.55 : 1, fontFamily: fontBody }}>
                    {paying ? 'Opening payment…' : `Pay ${naira(chosen)}`}
                  </button>
                </form>
                <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.7)', marginTop: 10, textAlign: 'center' }}>Paid once through Paystack. <a href="/refund-policy" style={{ color: theme.gold }}>Refund policy</a></p>
              </section>
            )}

            {report && (
              <section className="card two-col" style={{ padding: '1.25rem', marginBottom: '1rem' }}>
                <button type="button" onClick={printPdf} style={{ padding: '13px 0', background: theme.inkGreen, border: 'none', borderRadius: 6, fontSize: 15, fontWeight: 600, color: '#fff', cursor: 'pointer', fontFamily: fontBody }}>Save as PDF</button>
                <a href={`https://wa.me/?text=${encodeURIComponent(`LagosLandCheck report ${report.refNo}\n${label}\nResult: ${text?.title}\nhttps://lagoslandcheck.com`)}`} target="_blank" rel="noopener noreferrer"
                  style={{ padding: '13px 0', background: '#136B3A', borderRadius: 6, fontSize: 15, fontWeight: 600, color: '#fff', textDecoration: 'none', textAlign: 'center' }}>Share result on WhatsApp</a>
              </section>
            )}

            <AskBox context={[`Location: ${label}`, text ? `Result: ${text.title}. ${text.sub}` : `Free preview: ${preview?.concerns} warnings, data for ${preview?.covered} of 4 automated checks. Findings are locked until paid.`, ...checks.map(c => `${c.name}: ${STAMP[c.status]?.label}. ${c.summary}`)].join('\n')} />
          </>
        )}

        <p style={{ textAlign: 'center', fontSize: 13, color: theme.inkSoft, lineHeight: 1.7 }}>
          This is pre-screening, not legal advice. Always use a licensed Lagos property lawyer before you pay.<br />
          Help: <a href={`mailto:${SUPPORT}`} style={{ color: theme.inkGreen }}>{SUPPORT}</a>
        </p>
      </main>
      <Footer />
    </div>
  )
}

export default function ReportPage() {
  return <Suspense fallback={null}><ReportContent /></Suspense>
}
