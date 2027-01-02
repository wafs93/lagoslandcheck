/**
 * The WhatsApp assistant, on Meta's Cloud API. It sends one reply per message,
 * because Meta charges for replies after the first 1,000 a month.
 */
import { createHmac, timingSafeEqual } from 'node:crypto'
import { buildPreview } from './checks'
import { DocumentResult, readDocuments, sniff } from './documents'
import { isLagos } from './geo'
import { answerQuestion, previewFromText } from './locate'
import { countHit } from './rate-limit'
import { SITE_URL } from './report-email'
import { ReportPreview } from './types'

const GRAPH = 'https://graph.facebook.com/v27.0'
const MAX_FILE = 10_000_000

export interface WaMessage {
  id: string
  from: string
  type: string
  text?: { body: string }
  location?: { latitude: number; longitude: number; name?: string; address?: string }
  image?: { id: string }
  document?: { id: string }
}

export function config() {
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID
  const token = process.env.WHATSAPP_ACCESS_TOKEN
  const appSecret = process.env.WHATSAPP_APP_SECRET
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN
  return phoneId && token && appSecret && verifyToken ? { phoneId, token, appSecret, verifyToken } : null
}

export function validSignature(raw: string, header: string | null, appSecret: string): boolean {
  const expected = Buffer.from(`sha256=${createHmac('sha256', appSecret).update(raw).digest('hex')}`)
  const given = Buffer.from(header || '')
  return given.length === expected.length && timingSafeEqual(given, expected)
}

/**
 * Links a WhatsApp account to this app. Without it Meta accepts messages but
 * never passes them on. Safe to repeat, and it only works for accounts our own
 * token already manages.
 */
export async function linkAccount(accountId: string): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(`${GRAPH}/${accountId}/subscribed_apps`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config()!.token}` },
    signal: AbortSignal.timeout(10000),
  })
  const json = (await res.json().catch(() => null)) as { success?: boolean; error?: { message?: string; code?: number } } | null
  if (res.ok && json?.success) return { ok: true }
  console.error('[WHATSAPP_LINK_FAIL]', res.status, json?.error?.code, json?.error?.message)
  return { ok: false, error: `Meta refused (${res.status}, code ${json?.error?.code ?? 'none'})` }
}

async function send(to: string, body: string): Promise<void> {
  const c = config()!
  const res = await fetch(`${GRAPH}/${c.phoneId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${c.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: body.slice(0, 4000), preview_url: false } }),
    signal: AbortSignal.timeout(10000),
  })
  if (!res.ok) console.error('[WHATSAPP_SEND_FAIL]', res.status, (await res.text()).slice(0, 300))
}

async function download(mediaId: string): Promise<Buffer | null> {
  const headers = { Authorization: `Bearer ${config()!.token}` }
  const meta = await fetch(`${GRAPH}/${encodeURIComponent(mediaId)}`, { headers, signal: AbortSignal.timeout(10000) })
  if (!meta.ok) throw new Error(`WhatsApp media lookup ${meta.status}`)
  const info = (await meta.json()) as { url: string; file_size?: number }
  if ((info.file_size || 0) > MAX_FILE) return null
  const host = new URL(info.url).hostname
  if (!/(^|\.)(fbsbx|facebook|whatsapp)\.(com|net)$/.test(host)) throw new Error(`Unexpected media host ${host}`)
  const file = await fetch(info.url, { headers, signal: AbortSignal.timeout(20000) })
  if (!file.ok) throw new Error(`WhatsApp media download ${file.status}`)
  const bytes = Buffer.from(await file.arrayBuffer())
  return bytes.length > MAX_FILE ? null : bytes
}

const DISCLAIMER = 'This is pre-screening, not legal advice.'
const HELP = `Welcome to LagosLandCheck. Send me any of these:

📍 The land's location, as a WhatsApp pin, a Google Maps link, coordinates or an address
📄 A clear photo or PDF of a survey plan, C of O or deed
❓ A question about buying land in Lagos

${DISCLAIMER}`

const reportUrl = (lat: number, lng: number) => `${SITE_URL}/report?lat=${lat}&lng=${lng}`

function previewReply(p: ReportPreview): string {
  const noData = p.checks.filter(c => c.status === 'not_covered').map(c => `• ${c.name}`)
  return [
    `*${p.location_label || `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`}*`,
    p.confidence !== 'high' ? 'This is the area, not the exact plot. Send a pin or coordinates for the plot itself.' : '',
    p.covered === 0 ? 'We hold no data for this spot, so we cannot tell you anything about it yet.'
      : p.concerns > 0 ? `⚠️ *${p.concerns} warning${p.concerns === 1 ? '' : 's'} found.* Do not pay anything yet.`
      : 'No warnings in the data we hold. This is not a full clearance.',
    noData.length ? `We have no data here for:\n${noData.join('\n')}` : '',
    `See the map and get the full report:\n${reportUrl(p.lat, p.lng)}`,
    DISCLAIMER,
  ].filter(Boolean).join('\n\n')
}

function documentReply(r: DocumentResult): string {
  const d = r.documents[0]
  const facts = d.facts.filter(([k]) => !['Sides', 'Grid'].includes(k)).slice(0, 8).map(([k, v]) => `${k}: ${v}`)
  const found = r.findings.filter(f => f.level !== 'note').slice(0, 5).map(f => `${f.level === 'warning' ? '⚠️' : '✅'} *${f.title}.* ${f.detail}`)
  return [
    `*${d.name}*${d.readable === 'good' ? '' : ' (hard to read, a clearer photo may help)'}`,
    facts.join('\n'),
    found.join('\n\n'),
    r.location ? `Check the spot on the plan:\n${reportUrl(Number(r.location.lat.toFixed(6)), Number(r.location.lng.toFixed(6)))}` : '',
    `To compare several papers together:\n${SITE_URL}/documents`,
    'AI can misread a digit, so compare this with the paper. I cannot tell you if a document is genuine. Only the Land Registry can.',
  ].filter(Boolean).join('\n\n')
}

/** "Hello", "Helloo", "Hi there", "Good morning sir" and the like get the menu. */
export function isGreeting(t: string): boolean {
  return /^(hi+|hel+o+|hallo|hey+|yo|test(ing)?|good (morning|afternoon|evening|day)|how far|start|help|menu)([\s,!.?👋🙏]+(there|again|sir|ma|boss|bro|claude|lagos ?land ?check|please|hi+|hel+o+|good (morning|afternoon|evening)))*[\s,!.?👋🙏]*$/iu.test(t)
}

/** A question gets an answer. Anything else is treated as a place. */
function isQuestion(t: string): boolean {
  return !/https?:|\d+\.\d{3,}/.test(t) && (/\?\s*$/.test(t) || /^(what|how|why|when|who|which|is|are|can|could|should|do|does|will|abeg|please explain|explain)\b/i.test(t))
}

async function replyTo(m: WaMessage): Promise<string> {
  if (m.type === 'location' && m.location) {
    const { latitude: lat, longitude: lng, name, address } = m.location
    if (!isLagos(lat, lng)) return 'That location is outside Lagos. We only cover Lagos for now.'
    return previewReply(await buildPreview(lat, lng, (name || address || '').slice(0, 120), 'high'))
  }
  const mediaId = m.image?.id || m.document?.id
  if (mediaId) {
    if (await countHit('wa-doc', m.from, 86400) > 5) return `You have reached today's limit of 5 document checks here. Please come back tomorrow.`
    const bytes = await download(mediaId)
    if (!bytes) return 'That file is too large. Please send a photo, or a PDF under 10 MB.'
    const mime = sniff(bytes)
    if (!mime) return 'I can only read photos and PDFs. Please send the document as one of those.'
    const r = await readDocuments([{ name: 'whatsapp', mime, base64: bytes.toString('base64') }], '')
    return r.documents.length ? documentReply(r) : 'I could not find a land document in that. Please send a flat, well lit photo of the whole page.'
  }
  const text = m.text?.body.trim().slice(0, 1500) || ''
  if (!text || isGreeting(text)) return HELP
  if (isQuestion(text)) return `${await answerQuestion(text, '')}\n\n${DISCLAIMER}`
  const found = await previewFromText(text)
  return found.ok ? previewReply(found.preview) : `${found.error}\n\nYou can also send a WhatsApp location pin.`
}

export async function handleMessage(m: WaMessage): Promise<void> {
  // Meta sends the same message again when it doubts delivery.
  if (await countHit('wa-msg', m.id, 86400) > 1) return
  const used = await countHit('wa-user', m.from, 86400)
  if (used > 31) return
  if (used === 31) return send(m.from, 'You have reached the limit for today. Please message again tomorrow.')
  if (!['text', 'location', 'image', 'document'].includes(m.type)) {
    // Reactions need no answer. Voice notes and the rest get the menu.
    return m.type === 'reaction' ? undefined : send(m.from, HELP)
  }
  let reply: string
  try {
    reply = await replyTo(m)
  } catch (err) {
    console.error('[WHATSAPP_REPLY_FAIL]', m.type, err instanceof Error ? err.message : 'unknown')
    reply = 'Sorry, that did not work just now. Please send it again in a minute.'
  }
  await send(m.from, reply)
}
