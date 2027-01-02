export const maxDuration = 120

import { NextRequest, NextResponse, after } from 'next/server'
import { WaMessage, config, handleMessage, validSignature } from '@/lib/whatsapp'

/** Meta calls this once to confirm the webhook address. */
export async function GET(req: NextRequest) {
  const c = config()
  const q = req.nextUrl.searchParams
  if (c && q.get('hub.mode') === 'subscribe' && q.get('hub.verify_token') === c.verifyToken) {
    return new NextResponse(q.get('hub.challenge') || '', { headers: { 'Content-Type': 'text/plain' } })
  }
  return NextResponse.json({ error: 'Not available' }, { status: c ? 403 : 503 })
}

export async function POST(req: NextRequest) {
  const c = config()
  if (!c) return NextResponse.json({ error: 'Not available' }, { status: 503 })
  const raw = await req.text()
  if (!validSignature(raw, req.headers.get('x-hub-signature-256'), c.appSecret)) return NextResponse.json({ error: 'Bad signature' }, { status: 401 })
  try {
    const body = JSON.parse(raw) as { entry?: { changes?: { value?: { metadata?: { phone_number_id?: string }; messages?: WaMessage[]; statuses?: { status?: string; errors?: { code?: number; title?: string }[] }[] } }[] }[] }
    const values = (body.entry || []).flatMap(e => e.changes || []).map(x => x.value)
    const mine = values.filter(v => v?.metadata?.phone_number_id === c.phoneId)
    const messages = mine.flatMap(v => v?.messages || [])
    if (mine.length < values.length) console.warn('[WHATSAPP_OTHER_NUMBER]')
    // Meta can accept a reply and still fail to deliver it. It only says so here.
    for (const s of mine.flatMap(v => v?.statuses || [])) {
      if (s.status === 'failed') console.error('[WHATSAPP_NOT_DELIVERED]', s.errors?.[0]?.code, s.errors?.[0]?.title)
      else console.log('[WHATSAPP_STATUS]', s.status)
    }
    // Answer Meta at once, then do the work, or it sends everything again.
    if (messages.length) after(() => Promise.all(messages.map(handleMessage)))
  } catch (err) {
    console.error('[WHATSAPP_WEBHOOK_ERROR]', err)
  }
  return NextResponse.json({ received: true })
}
