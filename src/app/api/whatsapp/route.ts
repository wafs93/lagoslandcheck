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
    const body = JSON.parse(raw) as { entry?: { changes?: { value?: { metadata?: { phone_number_id?: string }; messages?: WaMessage[] } }[] }[] }
    const messages = (body.entry || []).flatMap(e => e.changes || []).map(x => x.value)
      .filter(v => v?.metadata?.phone_number_id === c.phoneId).flatMap(v => v?.messages || [])
    // Answer Meta at once, then do the work, or it sends everything again.
    if (messages.length) after(() => Promise.all(messages.map(handleMessage)))
  } catch (err) {
    console.error('[WHATSAPP_WEBHOOK_ERROR]', err)
  }
  return NextResponse.json({ received: true })
}
