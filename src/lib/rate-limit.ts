/**
 * Limits how often one visitor can use the costly routes. Counts are shared
 * across servers once migration 005 is in place; until then each server
 * instance keeps its own count, which is weaker but still slows abuse.
 */
import { createHash } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from './supabase'

const memory = new Map<string, { n: number; until: number }>()
let skipDbUntil = 0

function hitMemory(key: string, windowSeconds: number): number {
  const now = Date.now()
  if (memory.size > 5000) for (const [k, v] of memory) if (v.until < now) memory.delete(k)
  const cur = memory.get(key)
  if (!cur || cur.until < now) { memory.set(key, { n: 1, until: now + windowSeconds * 1000 }); return 1 }
  return ++cur.n
}

/** Returns a 429 response when the visitor is over the limit, otherwise null. */
export async function limit(req: NextRequest, name: string, max: number, windowSeconds: number): Promise<NextResponse | null> {
  const ip = req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown'
  const key = `${name}:${createHash('sha256').update(`${ip}:${process.env.SUPABASE_SERVICE_ROLE_KEY || ''}`).digest('hex').slice(0, 24)}`
  let count = hitMemory(key, windowSeconds)
  if (Date.now() > skipDbUntil) {
    try {
      const { data, error } = await supabaseAdmin().rpc('hit_rate_limit', { p_key: key, p_window_seconds: windowSeconds })
      if (error || typeof data !== 'number') skipDbUntil = Date.now() + 10 * 60 * 1000
      else count = Math.max(count, data)
    } catch { skipDbUntil = Date.now() + 10 * 60 * 1000 }
  }
  if (count <= max) return null
  return NextResponse.json(
    { error: 'You have reached the limit for now. Please try again later.' },
    { status: 429, headers: { 'Retry-After': String(windowSeconds) } },
  )
}
