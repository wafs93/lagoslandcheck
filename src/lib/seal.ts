/** Encrypts unpaid findings so the browser can carry them without being able to read them. */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { CheckResult } from './types'

export interface SealedReport { lat: number; lng: number; label: string; checks: CheckResult[] }

const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

function key(): Buffer {
  const secret = process.env.REPORT_SEAL_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!secret) throw new Error('No secret available to seal reports')
  return createHash('sha256').update(`llc-report-seal:${secret}`).digest()
}

export function seal(report: SealedReport): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(), iv)
  const body = Buffer.concat([cipher.update(JSON.stringify({ ...report, at: Date.now() }), 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url')
}

export function unseal(token: unknown): SealedReport | null {
  if (typeof token !== 'string' || token.length > 20000) return null
  try {
    const raw = Buffer.from(token, 'base64url')
    const d = createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12), { authTagLength: 16 })
    d.setAuthTag(raw.subarray(12, 28))
    const data = JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8'))
    return Date.now() - data.at <= MAX_AGE_MS ? data : null
  } catch {
    return null
  }
}
