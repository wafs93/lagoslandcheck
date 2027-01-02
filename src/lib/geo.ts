export interface LatLng { lat: number; lng: number }

export function isLagos(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= 6.0 && lat <= 7.0 && lng >= 2.5 && lng <= 4.5
}

export function distanceMetres(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLng = (b.lng - a.lng) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.sqrt(h))
}

export function pointInPolygon(p: LatLng, ring: LatLng[]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j]
    if ((a.lat > p.lat) !== (b.lat > p.lat) &&
        p.lng < ((b.lng - a.lng) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lng) inside = !inside
  }
  return inside
}

/** Shortest distance from a point to a line, on a local flat plane. */
export function distanceToLine(p: LatLng, line: LatLng[]): number {
  const k = Math.cos((p.lat * Math.PI) / 180) * 111320
  const pts = line.map(q => ({ x: (q.lng - p.lng) * k, y: (q.lat - p.lat) * 110574 }))
  let best = Infinity
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[Math.min(i + 1, pts.length - 1)]
    const dx = b.x - a.x, dy = b.y - a.y
    const len = dx * dx + dy * dy
    const t = len ? Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / len)) : 0
    best = Math.min(best, Math.hypot(a.x + t * dx, a.y + t * dy))
  }
  return best
}

/** PostgREST returns a geometry column as GeoJSON or as EWKB hex, depending on the PostGIS version. */
export function parsePoint(geom: unknown): LatLng | null {
  if (geom && typeof geom === 'object') {
    const c = (geom as { coordinates?: unknown }).coordinates
    if (Array.isArray(c) && typeof c[0] === 'number' && typeof c[1] === 'number') return { lng: c[0], lat: c[1] }
  }
  if (typeof geom === 'string' && /^[0-9a-f]{42,}$/i.test(geom)) {
    const b = Buffer.from(geom, 'hex')
    const le = b[0] === 1
    const type = le ? b.readUInt32LE(1) : b.readUInt32BE(1)
    if ((type & 0xff) !== 1) return null
    const at = type & 0x20000000 ? 9 : 5
    if (b.length < at + 16) return null
    return le
      ? { lng: b.readDoubleLE(at), lat: b.readDoubleLE(at + 8) }
      : { lng: b.readDoubleBE(at), lat: b.readDoubleBE(at + 8) }
  }
  return null
}
