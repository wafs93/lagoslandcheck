/**
 * Survey plan maths. The AI only reads figures off the paper; everything that
 * can be worked out is worked out here, so a result can be checked by hand.
 */
import proj4 from 'proj4'
import { LatLng, isLagos } from './geo'

// Minna datum to WGS84: EPSG 1168 shift (-92, -93, 122), accurate to some metres.
const MINNA = '+a=6378249.145 +b=6356514.869549776 +towgs84=-92,-93,122,0,0,0,0 +units=m +no_defs'
const GRIDS = {
  minna_utm31: { def: `+proj=utm +zone=31 ${MINNA}`, name: 'Minna / UTM zone 31N' },
  wgs84_utm31: { def: '+proj=utm +zone=31 +datum=WGS84 +units=m +no_defs', name: 'WGS84 / UTM zone 31N' },
  minna_west: { def: `+proj=tmerc +lat_0=4 +lon_0=4.5 +k=0.99975 +x_0=230738.26 +y_0=0 ${MINNA}`, name: 'Minna / Nigeria West Belt' },
}

export interface Fix { at: LatLng; grid: string; assumedDatum: boolean; swapped: boolean }

/** Turns plan coordinates into a map position, or null when they fall outside Lagos on every usual grid. */
export function toMap(easting: number, northing: number, datumText: string): Fix | null {
  const wgs = /wgs/i.test(datumText)
  const order: (keyof typeof GRIDS)[] = wgs ? ['wgs84_utm31', 'minna_west'] : ['minna_utm31', 'minna_west']
  for (const swapped of [false, true]) {
    const [e, n] = swapped ? [northing, easting] : [easting, northing]
    for (const key of order) {
      const [lng, lat] = proj4(GRIDS[key].def, 'WGS84', [e, n])
      if (isLagos(lat, lng) && lat > 6.3 && lat < 6.8 && lng > 2.65 && lng < 4.45) {
        return { at: { lat, lng }, grid: GRIDS[key].name, swapped, assumedDatum: !/wgs|minna|clarke/i.test(datumText) }
      }
    }
  }
  return null
}

export interface XY { x: number; y: number }

export function area(ring: XY[]): number {
  let s = 0
  ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; s += a.x * b.y - b.x * a.y })
  return Math.abs(s) / 2
}

/** Walks the sides of the plot. A correct plan ends up back where it started. */
export function traverse(sides: { bearing_degrees: number; bearing_minutes: number; distance_m: number }[]): { ring: XY[]; gap: number; perimeter: number } {
  const ring: XY[] = [{ x: 0, y: 0 }]
  let perimeter = 0
  for (const s of sides) {
    const b = ((s.bearing_degrees + s.bearing_minutes / 60) * Math.PI) / 180
    const last = ring[ring.length - 1]
    ring.push({ x: last.x + s.distance_m * Math.sin(b), y: last.y + s.distance_m * Math.cos(b) })
    perimeter += s.distance_m
  }
  const end = ring.pop()!
  return { ring, gap: Math.hypot(end.x, end.y), perimeter }
}
