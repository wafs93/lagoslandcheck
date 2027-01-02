export const maxDuration = 30

import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { requireAdminAuth } from '@/lib/admin-auth'
import { limit } from '@/lib/rate-limit'

export async function GET(req: NextRequest) {
  const blocked = await limit(req, 'admin', 60, 900)
  if (blocked) return blocked
  const auth = requireAdminAuth(req)
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status })
  }

  try {
    const db = supabaseAdmin()
    const { data, error } = await db
      .from('verification_reports')
      .select('*')
      .eq('request_tier', 'verified')
      .eq('manual_status', 'pending')
      .order('created_at', { ascending: true })

    if (error) {
      console.error('[ADMIN_MANUAL_CHECKS_LIST_ERROR]', error)
      return NextResponse.json({ error: 'Could not load manual checks queue' }, { status: 500 })
    }

    const items = (data ?? []).map(r => ({
      id: r.id, created_at: r.created_at, lat: r.lat, lng: r.lng, request_tier: r.request_tier, manual_status: r.manual_status,
      location_label: r.location_label || r.results_json?.locationLabel || null,
      owner_name: r.owner_name || r.results_json?.ownerName || null,
    }))
    return NextResponse.json({ items })
  } catch (err) {
    console.error('[ADMIN_MANUAL_CHECKS_ROUTE_ERROR]', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 500 }
    )
  }
}
