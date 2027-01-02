export const maxDuration = 60

import { NextRequest, NextResponse } from 'next/server'
import { fulfilPayment } from '@/lib/paystack'
import { limit } from '@/lib/rate-limit'

export async function POST(req: NextRequest) {
  const blocked = await limit(req, 'payment', 40, 600)
  if (blocked) return blocked
  try {
    const { paymentRef, lat, lng, sealed } = await req.json()
    if (typeof paymentRef !== 'string' || !/^[\w.=-]{6,100}$/.test(paymentRef)) {
      return NextResponse.json({ error: 'Missing payment reference' }, { status: 400 })
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return NextResponse.json({ error: 'Invalid coordinates' }, { status: 400 })
    }
    const done = await fulfilPayment({ paymentRef, lat, lng, sealed })
    if (!done.ok) return NextResponse.json({ success: false, error: done.error }, { status: done.status })
    return NextResponse.json({ success: true, report: done.report })
  } catch (err) {
    console.error('[PAYMENT_VERIFY_ROUTE_ERROR]', err)
    return NextResponse.json(
      { success: false, error: 'We could not open your report just now. If you have paid, your money is recorded: refresh this page or email support@lagoslandcheck.com with your payment reference.' },
      { status: 502 },
    )
  }
}
