export const maxDuration = 60

import { NextRequest, NextResponse } from 'next/server'
import { answerQuestion, previewFromText } from '@/lib/locate'
import { limit } from '@/lib/rate-limit'

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null)
  const input = typeof body?.input === 'string' ? body.input.trim().slice(0, 1500) : ''
  if (!input) return NextResponse.json({ error: 'Enter a location first' }, { status: 400 })

  if (body.mode === 'chat') {
    const blocked = await limit(req, 'chat', 20, 3600)
    if (blocked) return blocked
    try {
      return NextResponse.json({ text: await answerQuestion(input, typeof body.context === 'string' ? body.context.slice(0, 3000) : '') })
    } catch (err) {
      console.error('[CHAT_ERROR]', err)
      return NextResponse.json({ error: 'The assistant is unavailable just now. Please try again.' }, { status: 502 })
    }
  }

  const blocked = await limit(req, 'check', 20, 3600)
  if (blocked) return blocked
  try {
    const found = await previewFromText(input)
    return found.ok ? NextResponse.json(found.preview) : NextResponse.json({ error: found.error }, { status: 422 })
  } catch (err) {
    console.error('[AGENT_ERROR]', err)
    return NextResponse.json({ error: 'The check could not run. Please try again in a minute.' }, { status: 502 })
  }
}
