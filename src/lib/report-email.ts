import { Resend } from 'resend'
import { applyTierVisibility, computeDisplayVerdict, verdictText } from './pdf-template'
import type { PaidReport } from './paystack'

const FROM_EMAIL = process.env.RESEND_FROM_EMAIL || 'LagosLandCheck <support@lagoslandcheck.com>'
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://lagoslandcheck.com'

const STATUS: Record<string, { label: string; bg: string; text: string }> = {
  clear:       { label: 'CLEAR', bg: '#DCFCE7', text: '#15803D' },
  caution:     { label: 'CAUTION', bg: '#FEF3C7', text: '#B45309' },
  critical:    { label: 'HIGH RISK', bg: '#FEE2E2', text: '#991B1B' },
  not_covered: { label: 'NO DATA', bg: '#F3F4F6', text: '#4B5563' },
  locked:      { label: 'NOT INCLUDED', bg: '#F3F4F6', text: '#4B5563' },
  pending:     { label: 'PENDING', bg: '#DBEAFE', text: '#1D4ED8' },
}

const VERDICT_COLOR = {
  CLEAR: { color: '#15803D', bg: '#DCFCE7' },
  CAUTION: { color: '#B45309', bg: '#FEF3C7' },
  CRITICAL: { color: '#991B1B', bg: '#FEE2E2' },
  PARTIAL: { color: '#334155', bg: '#F1F5F9' },
}

function escapeHtml(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function reportLink(lat: number, lng: number, paymentRef: string): string {
  return `${SITE_URL}/report?lat=${lat}&lng=${lng}&paymentRef=${encodeURIComponent(paymentRef)}`
}

function buildEmailHtml(paymentRef: string, report: PaidReport): string {
  const { refNo, lat, lng, tier, locationLabel } = report
  // Manual review is never complete at send time: this goes out right after payment.
  const checks = applyTierVisibility(report.checks, { tier, manualStatus: 'pending' })
  const verdict = computeDisplayVerdict(report.checks, tier, { manualStatus: 'pending' })
  const text = verdictText(verdict, report.checks)
  const v = { ...VERDICT_COLOR[verdict.level], label: escapeHtml(text.title), sub: escapeHtml(text.sub) }
  const date = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' })
  const deepLink = reportLink(lat, lng, paymentRef)

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
  body{margin:0;padding:0;background:#F7F8FA;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1A2332;-webkit-font-smoothing:antialiased}
  .wrap{max-width:640px;margin:0 auto;background:#fff}
  .head{background:#07382C;padding:28px 32px;color:#fff;border-bottom:3px solid #CFAF6E}
  .brand{font-size:18px;font-weight:800;letter-spacing:-0.3px}
  .brand-sub{font-size:10px;color:#CFAF6E;letter-spacing:2px;font-family:Menlo,Monaco,monospace;margin-top:4px}
  .ref-bar{padding:14px 32px;background:#F7F8FA;border-bottom:1px solid #E5E7EB;font-family:Menlo,Monaco,monospace;font-size:11px;color:#5C6B7A;letter-spacing:0.5px}
  .ref-bar strong{color:#1A2332;font-weight:600}
  .body{padding:32px}
  h1{margin:0 0 8px;font-size:22px;font-weight:800;letter-spacing:-0.4px;color:#1A2332}
  .lede{font-size:14px;color:#5C6B7A;line-height:1.6;margin:0 0 24px}
  .verdict{background:${v.bg};border-left:4px solid ${v.color};padding:18px 22px;border-radius:0 6px 6px 0;margin:0 0 24px}
  .verdict-label{font-size:10px;font-family:Menlo,monospace;color:${v.color};letter-spacing:2px;font-weight:600;margin-bottom:4px}
  .verdict-title{font-size:18px;font-weight:800;color:${v.color};letter-spacing:-0.3px;line-height:1.2;margin-bottom:6px}
  .verdict-sub{font-size:13px;color:${v.color};opacity:0.9;line-height:1.5}
  .subject{border:1px solid #E5E7EB;border-radius:6px;overflow:hidden;margin:0 0 24px}
  .subject-body{padding:16px 20px;background:#fafbfc}
  .srow{display:table;width:100%;padding:6px 0;border-bottom:1px dashed #E5E7EB}
  .srow:last-child{border:none}
  .skey{display:table-cell;font-size:10px;font-family:Menlo,monospace;color:#5C6B7A;letter-spacing:1px;text-transform:uppercase}
  .sval{display:table-cell;font-size:12px;font-family:Menlo,monospace;color:#1A2332;font-weight:500;text-align:right}
  .section-tag{font-size:10px;font-family:Menlo,monospace;color:#5C6B7A;letter-spacing:2px;font-weight:600;margin:0 0 12px;text-transform:uppercase}
  .check{border:1px solid #E5E7EB;border-radius:6px;padding:14px 16px;margin-bottom:8px}
  .check-head{display:table;width:100%;margin-bottom:6px}
  .check-name{display:table-cell;font-size:14px;font-weight:700;color:#1A2332;vertical-align:middle}
  .check-pill{display:table-cell;text-align:right;vertical-align:middle;width:90px}
  .pill{display:inline-block;font-size:9px;font-family:Menlo,monospace;font-weight:700;padding:3px 8px;border-radius:3px;letter-spacing:1px}
  .check-summary{font-size:13px;color:#374151;line-height:1.5;margin:0 0 6px}
  .check-details{font-size:12px;color:#5C6B7A;line-height:1.6;padding-top:8px;border-top:1px dashed #E5E7EB}
  .cta-wrap{margin:28px 0;text-align:center}
  .cta{display:inline-block;background:#07382C;color:#ffffff !important;text-decoration:none;padding:14px 32px;border-radius:8px;font-size:14px;font-weight:700;letter-spacing:0.2px}
  .cta-sub{font-size:11px;color:#5C6B7A;margin-top:10px;font-family:Menlo,monospace;line-height:1.6}
  .actions{background:#F7F8FA;border-radius:6px;padding:18px 22px;margin:24px 0}
  .actions h3{margin:0 0 10px;font-size:11px;font-family:Menlo,monospace;color:#07382C;letter-spacing:1.5px;font-weight:600}
  .actions ol{margin:0;padding-left:20px;font-size:13px;color:#374151;line-height:1.8}
  .disclaimer{font-size:11px;color:#5C6B7A;line-height:1.6;padding:14px 0;border-top:1px solid #E5E7EB;margin-top:24px}
  .foot{padding:20px 32px;background:#F7F8FA;border-top:1px solid #E5E7EB;font-size:11px;color:#5C6B7A;font-family:Menlo,monospace;line-height:1.8}
  .foot a{color:#07382C;text-decoration:none}
</style></head>
<body>
<div class="wrap">
  <div class="head">
    <div class="brand">LagosLandCheck</div>
    <div class="brand-sub">VERIFICATION INTELLIGENCE</div>
  </div>
  <div class="ref-bar">REF · <strong>${refNo}</strong> &nbsp;·&nbsp; ${date.toUpperCase()}</div>
  <div class="body">
    <h1>Your verification report is ready</h1>
    <p class="lede">${tier === 'verified' ? 'Your automated checks are done. We are now doing the court and Land Use Charge checks by hand, and we will email you when they are ready, usually within 24 to 48 hours.' : 'Your automated checks are done. The findings are below, and you can open the full report and save it as a PDF from the link further down.'}</p>

    <div class="verdict">
      <div class="verdict-label">RISK VERDICT</div>
      <div class="verdict-title">${v.label}</div>
      <div class="verdict-sub">${v.sub}</div>
    </div>

    <div class="section-tag">SUBJECT PARCEL</div>
    <div class="subject">
      <div class="subject-body">
        <div class="srow"><span class="skey">Coordinates</span><span class="sval">${lat.toFixed(5)}°N, ${lng.toFixed(5)}°E</span></div>
        ${locationLabel ? `<div class="srow"><span class="skey">Description</span><span class="sval">${escapeHtml(locationLabel.slice(0,50))}</span></div>` : ''}
        <div class="srow"><span class="skey">Reference</span><span class="sval">${refNo}</span></div>
        <div class="srow"><span class="skey">Generated</span><span class="sval">${date}</span></div>
      </div>
    </div>

    <div class="section-tag">WHAT WE CHECKED</div>
    ${checks.map(c => {
      const s = STATUS[c.status] || STATUS.not_covered
      return `
      <div class="check">
        <div class="check-head">
          <div class="check-name">${escapeHtml(c.name)}</div>
          <div class="check-pill"><span class="pill" style="background:${s.bg};color:${s.text}">${s.label}</span></div>
        </div>
        <div class="check-summary">${escapeHtml(c.summary)}</div>
        ${c.details ? `<div class="check-details">${escapeHtml(c.details)}</div>` : ''}
      </div>`
    }).join('')}

    <div class="cta-wrap">
      <a href="${deepLink}" class="cta">Open full report</a>
      <div class="cta-sub">Keep this link private. Anyone who has it can open your report.</div>
    </div>

    <div class="actions">
      <h3>RECOMMENDED NEXT STEPS</h3>
      <ol>
        <li>Forward this report to a licensed Lagos property lawyer</li>
        <li>Instruct a full Land Registry title search at Alausa</li>
        <li>Verify the Certificate of Occupancy directly at the Land Registry</li>
        <li>Commission a SURCON-registered surveyor for on-site beacon verification</li>
      </ol>
    </div>

    <div class="disclaimer">
      <strong>Legal disclaimer:</strong> This report is a pre-screening intelligence tool. It does not constitute legal advice and does not replace a physical Land Registry search by a licensed Nigerian property lawyer. LagosLandCheck accepts no liability for decisions made solely on the basis of this report.
    </div>
  </div>

  <div class="foot">
    Questions? Reply to this email or contact <a href="mailto:support@lagoslandcheck.com">support@lagoslandcheck.com</a><br>
    LagosLandCheck · <a href="${SITE_URL}">lagoslandcheck.com</a> · Ref ${refNo}
  </div>
</div>
</body></html>`
}

export async function sendReportEmail(to: string, paymentRef: string, report: PaidReport): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) { console.error('[REPORT_EMAIL_SKIPPED] RESEND_API_KEY not configured', { paymentRef }); return }
  try {
    const { error } = await new Resend(apiKey).emails.send({
      from: FROM_EMAIL,
      to,
      replyTo: 'support@lagoslandcheck.com',
      subject: `Your LagosLandCheck Report · ${report.refNo}`,
      html: buildEmailHtml(paymentRef, report),
    })
    if (error) console.error('[REPORT_EMAIL_FAIL]', { paymentRef, message: error.message })
  } catch (err) {
    console.error('[REPORT_EMAIL_FAIL]', { paymentRef, err })
  }
}
