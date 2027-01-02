/**
 * Free map data from OpenStreetMap: no key, no billing.
 * Nominatim allows 1 request a second and no autocomplete, so it is only called
 * when a visitor submits an address. Data (c) OpenStreetMap contributors, ODbL.
 */
import { LatLng, distanceMetres, isLagos } from './geo'

const UA = 'LagosLandCheck/2.0 (https://lagoslandcheck.com; support@lagoslandcheck.com)'

// An address only ever gets close, so callers treat every hit as approximate.
export interface GeocodeHit extends LatLng { formatted: string }

const cache = new Map<string, GeocodeHit | null>()
let lastCall = 0

/** Keeps this server to Nominatim's one request a second. */
async function takeTurn(): Promise<void> {
  const wait = lastCall + 1100 - Date.now()
  lastCall = Math.max(Date.now(), lastCall + 1100)
  if (wait > 0) await new Promise(r => setTimeout(r, wait))
}

async function search(q: string): Promise<(LatLng & { formatted: string }) | null> {
  await takeTurn()
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=3&countrycodes=ng&viewbox=2.5,7.0,4.5,6.0&bounded=1&q=${encodeURIComponent(q)}`
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) })
  if (!res.ok) throw new Error(`Address search ${res.status}`)
  const rows = (await res.json()) as { lat: string; lon: string; display_name: string }[]
  for (const r of rows) {
    const lat = Number(r.lat), lng = Number(r.lon)
    if (isLagos(lat, lng)) return { lat, lng, formatted: r.display_name }
  }
  return null
}

/** Tries the full address, then drops the most specific part each time. */
export async function geocode(address: string): Promise<GeocodeHit | null> {
  const clean = address.replace(/\s+/g, ' ').trim().slice(0, 200)
  const key = clean.toLowerCase()
  if (cache.has(key)) return cache.get(key)!
  const parts = clean.split(',').map(s => s.trim()).filter(s => s && !/^(lagos( state)?|nigeria)$/i.test(s))
  const tries: string[] = []
  for (let i = 0; i < parts.length && tries.length < 4; i++) tries.push([...parts.slice(i), 'Lagos'].join(', '))
  let hit: GeocodeHit | null = null
  for (let i = 0; i < tries.length && !hit; i++) {
    hit = await search(tries[i])
  }
  if (cache.size > 500) cache.clear()
  cache.set(key, hit)
  return hit
}

const places = new Map<string, string>()

async function lookUpPlace(lat: number, lng: number): Promise<string> {
  await takeTurn()
  const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&accept-language=en&lat=${lat}&lon=${lng}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(4000) })
  if (!res.ok) throw new Error(`Place name ${res.status}`)
  const { lat: pLat, lon: pLng, address: a } = (await res.json()) as { lat?: string; lon?: string; address?: Record<string, string> }
  // A name from far away would mislead more than plain coordinates.
  if (!a || distanceMetres({ lat, lng }, { lat: Number(pLat), lng: Number(pLng) }) > 2000) return ''
  const close = a.road || a.residential || a.neighbourhood || a.quarter
  const area = a.town || a.suburb || a.village || a.city
  const parts = [...new Set([close, area, close && area ? '' : a.county].filter(Boolean))]
  return parts.length ? `Near ${parts.join(', ')}` : ''
}

/** "Near Thomas Estate, Ajah", or '' when there is no good name or the lookup is slow. */
export async function placeName(lat: number, lng: number): Promise<string> {
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`
  if (places.has(key)) return places.get(key)!
  try {
    const name = await Promise.race([
      lookUpPlace(lat, lng),
      new Promise<never>((_, no) => setTimeout(() => no(new Error('Place name took too long')), 4500)),
    ])
    if (places.size > 500) places.clear()
    places.set(key, name)
    return name
  } catch (err) {
    console.error('[PLACE_NAME_FAIL]', err instanceof Error ? err.message : err)
    return ''
  }
}

export interface OsmWay { tags: Record<string, string>; points: LatLng[] }

export async function nearbyFeatures(lat: number, lng: number): Promise<OsmWay[]> {
  const at = (r: number) => `(around:${r},${lat},${lng})`
  const query = `[out:json][timeout:12];(way["building"]${at(200)};way["waterway"]${at(150)};way["natural"~"^(water|wetland|coastline)$"]${at(150)};way["highway"]${at(100)};);out tags geom 400;`
  const hosts = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']
  let last: unknown
  for (const host of hosts) {
    try {
      const res = await fetch(host, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA },
        body: 'data=' + encodeURIComponent(query),
        signal: AbortSignal.timeout(14000),
      })
      if (!res.ok) throw new Error(`Map data ${res.status}`)
      const json = (await res.json()) as { remark?: string; elements: { tags?: Record<string, string>; geometry?: { lat: number; lon: number }[] }[] }
      if (json.remark) throw new Error(`Map data: ${json.remark}`)
      return json.elements
        .filter(e => e.geometry?.length)
        .map(e => ({ tags: e.tags || {}, points: e.geometry!.map(g => ({ lat: g.lat, lng: g.lon })) }))
    } catch (err) { last = err }
  }
  throw last
}
