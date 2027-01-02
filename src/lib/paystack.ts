/** Confirms a payment with Paystack, saves the paid report once, and emails it. */
import { createHmac, timingSafeEqual } from 'node:crypto'
import { after } from 'next/server'
import { supabaseAdmin } from './supabase'
import { ReportTier, buildReportSignature, tierFromAmount } from './payment-signature'
import { CheckResult } from './types'
import { runAllChecks } from './checks'
import { unseal } from './seal'
import { sendReportEmail } from './report-email'

interface Transaction {
  status?: string
  amount?: number
  reference?: string
  currency?: string
  metadata?: unknown
  customer?: { email?: string | null } | null
}

export interface PaidReport {
  lat: number
  lng: number
  locationLabel: string
  tier: ReportTier
  refNo: string
  checks: CheckResult[]
}

export type FulfilResult = { ok: true; report: PaidReport } | { ok: false; status: number; error: string }

interface FulfilArgs { paymentRef: string; lat?: number; lng?: number; sealed?: unknown }

function secret(): string {
  const s = process.env.PAYSTACK_SECRET_KEY
  if (!s) throw new Error('PAYSTACK_SECRET_KEY not configured')
  return s
}

export function validWebhook(rawBody: string, signature: string | null): boolean {
  if (!signature) return false
  const expected = Buffer.from(createHmac('sha512', secret()).update(rawBody).digest('hex'))
  const given = Buffer.from(signature)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

async function fetchTransaction(ref: string): Promise<Transaction | null> {
  const res = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(ref)}`, {
    headers: { Authorization: `Bearer ${secret()}` },
    signal: AbortSignal.timeout(10000),
    cache: 'no-store',
  })
  const json = await res.json().catch(() => null)
  if (res.ok && json?.status) return json.data as Transaction
  console.error('[PAYSTACK_VERIFY_ERROR]', { status: res.status, ref, message: json?.message })
  if (res.status >= 500 || res.status === 401) throw new Error('Paystack could not confirm the payment')
  return null
}

function readMetadata(raw: unknown): { lat?: number; lng?: number; label?: string; owner?: string } {
  let m = raw
  if (typeof m === 'string') { try { m = JSON.parse(m) } catch { return {} } }
  if (!m || typeof m !== 'object') return {}
  const o = m as Record<string, unknown>
  const num = (v: unknown) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined)
  const str = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 200) : undefined)
  return { lat: num(o.lat), lng: num(o.lng), label: str(o.label), owner: str(o.owner) }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>

async function findRow(ref: string): Promise<Row | null> {
  const { data, error } = await supabaseAdmin().from('verification_reports').select('*').eq('payment_ref', ref).maybeSingle()
  if (error) throw new Error(error.message)
  return data
}

async function openRow(row: Row, lat?: number, lng?: number): Promise<FulfilResult> {
  if (lat !== undefined && lng !== undefined && buildReportSignature(row.lat, row.lng) !== buildReportSignature(lat, lng)) {
    return { ok: false, status: 409, error: 'This payment was used for a different location' }
  }
  const saved = row.results_json || {}
  let checks = saved.v === 2 ? (saved.checks as CheckResult[]) : null
  if (!checks) {
    // Reports from before this version never stored trustworthy findings.
    checks = await runAllChecks(row.lat, row.lng)
    const { error } = await supabaseAdmin().from('verification_reports')
      .update({ results_json: { ...saved, v: 2, checks } }).eq('id', row.id)
    if (error) console.error('[REPORT_REFRESH_FAIL]', row.id, error.message)
  }
  return {
    ok: true,
    report: {
      lat: row.lat, lng: row.lng, checks,
      locationLabel: saved.locationLabel || row.location_label || '',
      tier: tierFromAmount(row.payment_amount_kobo) || (row.request_tier === 'verified' ? 'verified' : 'instant'),
      refNo: saved.refNo || `LLC-${String(row.id).slice(0, 8).toUpperCase()}`,
    },
  }
}

export async function fulfilPayment({ paymentRef, lat, lng, sealed }: FulfilArgs): Promise<FulfilResult> {
  const existing = await findRow(paymentRef)
  if (existing) return openRow(existing, lat, lng)

  const tx = await fetchTransaction(paymentRef)
  if (!tx) return { ok: false, status: 402, error: 'We could not find this payment' }
  if (tx.status !== 'success' || tx.reference !== paymentRef) return { ok: false, status: 402, error: 'This payment has not gone through' }
  const tier = tierFromAmount(tx.amount)
  if (!tier || (tx.currency && tx.currency !== 'NGN')) return { ok: false, status: 402, error: 'The amount paid does not match a report price' }

  // The location recorded with Paystack at checkout wins over the browser's.
  const meta = readMetadata(tx.metadata)
  const at = { lat: meta.lat ?? lat, lng: meta.lng ?? lng }
  if (at.lat === undefined || at.lng === undefined) return { ok: false, status: 400, error: 'No location is attached to this payment' }
  if (lat !== undefined && lng !== undefined && buildReportSignature(at.lat, at.lng) !== buildReportSignature(lat, lng)) {
    return { ok: false, status: 409, error: 'This payment was made for a different location' }
  }

  // Use the findings the buyer previewed, so the report matches what was sold.
  const opened = unseal(sealed)
  const match = opened && buildReportSignature(opened.lat, opened.lng) === buildReportSignature(at.lat, at.lng) ? opened : null
  const checks = match?.checks || (await runAllChecks(at.lat, at.lng))
  const locationLabel = match?.label || meta.label || ''
  const refNo = `LLC-${paymentRef.replace(/[^a-z0-9]/gi, '').slice(-8).toUpperCase()}`
  const email = tx.customer?.email || null

  const row: Row = {
    lat: at.lat,
    lng: at.lng,
    overall: checks.some(c => c.status === 'critical') ? 'CRITICAL' : 'CAUTION',
    payment_ref: paymentRef,
    payment_status: tx.status,
    payment_amount_kobo: tx.amount,
    payment_email: email,
    payment_verified_at: new Date().toISOString(),
    request_tier: tier,
    manual_status: tier === 'verified' ? 'pending' : 'not_required',
    results_json: { v: 2, refNo, locationLabel, ownerName: meta.owner || null, checks, report_signature: buildReportSignature(at.lat, at.lng) },
  }
  const { error } = await supabaseAdmin().from('verification_reports').insert(row)
  if (error) {
    // Two requests for one payment can arrive together: the other one saved it.
    const other = await findRow(paymentRef)
    if (other) return openRow(other, lat, lng)
    console.error('[REPORT_SAVE_FAIL]', { paymentRef, message: error.message })
    throw new Error('Your payment went through but the report could not be saved')
  }

  const report: PaidReport = { lat: at.lat, lng: at.lng, locationLabel, tier, refNo, checks }
  if (email) after(() => sendReportEmail(email, paymentRef, report))
  return { ok: true, report }
}
