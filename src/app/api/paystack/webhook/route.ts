export const maxDuration = 60

import { NextRequest, NextResponse } from 'next/server'
import { fulfilPayment, validWebhook } from '@/lib/paystack'

// Saves the report even when the buyer closes the page straight after paying.
// Paystack retries on any reply other than 200.
export async function POST(req: NextRequest) {
  const raw = await req.text()
  try {
    if (!validWebhook(raw, req.headers.get('x-paystack-signature'))) return NextResponse.json({ error: 'Bad signature' }, { status: 401 })
    const event = JSON.parse(raw)
    if (event.event === 'charge.success' && typeof event.data?.reference === 'string') {
      const done = await fulfilPayment({ paymentRef: event.data.reference })
      if (!done.ok) console.error('[PAYSTACK_WEBHOOK_SKIPPED]', { reference: event.data.reference, error: done.error })
    }
    return NextResponse.json({ received: true })
  } catch (err) {
    console.error('[PAYSTACK_WEBHOOK_ERROR]', err)
    return NextResponse.json({ error: 'Try again' }, { status: 500 })
  }
}
