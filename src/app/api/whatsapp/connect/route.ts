import { NextRequest, NextResponse } from 'next/server'
import { limit } from '@/lib/rate-limit'
import { config, linkAccount } from '@/lib/whatsapp'

/** One-off setup step: links a WhatsApp account to the app. It reveals nothing and changes nothing else. */
export async function POST(req: NextRequest) {
  const blocked = await limit(req, 'wa-connect', 5, 3600)
  if (blocked) return blocked
  if (!config()) return NextResponse.json({ error: 'Not available' }, { status: 503 })
  const account = (await req.json().catch(() => null))?.account
  if (typeof account !== 'string' || !/^\d{6,25}$/.test(account)) return NextResponse.json({ error: 'Missing account' }, { status: 400 })
  try {
    const r = await linkAccount(account)
    return NextResponse.json(r, { status: r.ok ? 200 : 502 })
  } catch {
    return NextResponse.json({ ok: false, error: 'Meta did not answer' }, { status: 502 })
  }
}
