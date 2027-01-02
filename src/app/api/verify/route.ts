export const maxDuration = 60

import { NextRequest, NextResponse } from 'next/server'
import { buildPreview } from '@/lib/checks'
import { isLagos } from '@/lib/geo'
import { limit } from '@/lib/rate-limit'

export async function POST(req: NextRequest) {
  const blocked = await limit(req, 'check', 20, 3600)
  if (blocked) return blocked
  try {
    const { lat, lng, label } = await req.json()
    if (typeof lat !== 'number' || typeof lng !== 'number' || !isLagos(lat, lng)) {
      return NextResponse.json({ error: 'That location is outside Lagos' }, { status: 400 })
    }
    return NextResponse.json(await buildPreview(lat, lng, typeof label === 'string' ? label.slice(0, 120) : '', 'high'))
  } catch (err) {
    console.error('[VERIFY_ROUTE_ERROR]', err)
    return NextResponse.json({ error: 'The check could not run. Please try again.' }, { status: 500 })
  }
}
