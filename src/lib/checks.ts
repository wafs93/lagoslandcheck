/**
 * The automated land checks. Server only.
 *
 * Rule for every check: finding nothing is not a pass. When we hold no record
 * for a spot the status is 'not_covered', because telling a buyer "clear" on
 * the strength of missing data could cost them the land.
 */
import { randomUUID } from 'node:crypto'
import { supabaseAdmin } from './supabase'
import { CheckResult, ReportPreview } from './types'
import { LatLng, distanceMetres, distanceToLine, parsePoint, pointInPolygon } from './geo'
import { nearbyFeatures, placeName } from './osm'
import { seal } from './seal'
import { pastWaterDistance } from './water-history'

export const CHECK_NAMES: Record<string, string> = {
  satellite: 'Buildings, water & road access',
  gazette: 'Gazette & govt acquisition',
  flood: 'Flood & drainage risk',
  litigation: 'Court litigation search',
  luc: 'Land Use Charge status',
  fraud: 'Fraud zone & Omo Onile alert',
}
export const AUTOMATED = ['satellite', 'gazette', 'flood', 'fraud']

function result(id: string, status: CheckResult['status'], summary: string, details: string): CheckResult {
  return { id, name: CHECK_NAMES[id], status, summary, details }
}

function unavailable(id: string, err: unknown, whatToDo: string): CheckResult {
  console.error(`[CHECK_FAIL] ${id} ::`, err instanceof Error ? err.message : err)
  return result(id, 'not_covered', 'This check could not run just now.', `No result was returned, so treat this as unchecked. ${whatToDo}`)
}

// The id stays 'satellite' so reports saved before the map change still open.
async function checkMap(lat: number, lng: number): Promise<CheckResult> {
  try {
    const here = { lat, lng }
    const ways = await nearbyFeatures(lat, lng)
    const buildings = ways.filter(w => w.tags.building)
    const roads = ways.filter(w => w.tags.highway)
    const water = ways.filter(w => w.tags.waterway || w.tags.natural)
    const on = buildings.find(b => pointInPolygon(here, b.points))
    const waterDist = Math.min(Infinity, ...water.map(w => pointInPolygon(here, w.points) && w.tags.natural !== 'coastline' ? 0 : distanceToLine(here, w.points)))
    const roadDist = Math.min(Infinity, ...roads.map(r => distanceToLine(here, r.points)))

    const road = Number.isFinite(roadDist)
      ? `The nearest mapped road is about ${Math.round(roadDist)}m away.`
      : 'No road is mapped within 100m, so confirm access on site.'
    const limits = 'Source: OpenStreetMap. Map data can lag behind what is on the ground, so confirm with a site visit or recent photos.'

    if (on || waterDist <= 30) {
      const found = [
        on ? 'A building is already mapped on this exact point' : '',
        waterDist <= 30 ? (waterDist === 0 ? 'The point sits inside mapped water or wetland' : `Water or a drainage channel is mapped about ${Math.round(waterDist)}m away`) : '',
      ].filter(Boolean).join('. ')
      return result('satellite', 'caution', `${found}.`,
        `${on ? 'If the seller described this as empty land, ask for an explanation before going further. ' : ''}${waterDist <= 30 ? 'Ask a surveyor about drainage setbacks. ' : ''}${road} ${limits}`)
    }
    if (buildings.length === 0) {
      return result('satellite', 'not_covered', 'Buildings in this area are not mapped yet.',
        `We cannot tell from map data whether this land is empty. ${road} ${limits}`)
    }
    return result('satellite', 'clear', 'No building or water is mapped on this point.',
      `The surrounding area is mapped (${buildings.length} building${buildings.length === 1 ? '' : 's'} within 200m) and none covers this point. ${Number.isFinite(waterDist) ? `The nearest mapped water is about ${Math.round(waterDist)}m away. ` : ''}${road} ${limits}`)
  } catch (err) {
    return unavailable('satellite', err, 'Confirm on site that the land is empty and has road access.')
  }
}

interface GazetteRow { gazette_ref: string; gazette_year: number; purpose: string; radius_metres: number | null; geom: unknown }

async function checkGazette(lat: number, lng: number): Promise<CheckResult> {
  const next = "Ask a surveyor to chart the survey plan at the Surveyor General's office in Alausa before any payment."
  try {
    const { data, error } = await supabaseAdmin()
      .from('gazette_acquisitions')
      .select('gazette_ref, gazette_year, purpose, radius_metres, geom')
      .not('geom', 'is', null)
      .limit(1000)
    if (error) throw new Error(error.message)
    const rows = ((data || []) as GazetteRow[]).map(r => ({ ...r, at: parsePoint(r.geom) }))
    if (rows.some(r => !r.at)) throw new Error('Unreadable geometry in gazette_acquisitions')
    // Each record covers its own radius, and big acquisitions reach well past 500m.
    const hit = rows
      .map(r => ({ r, d: distanceMetres({ lat, lng }, r.at as LatLng), radius: Math.max(r.radius_metres || 0, 500) }))
      .filter(x => x.d <= x.radius)
      .sort((a, b) => a.d - b.d)[0]
    if (!hit) {
      return result('gazette', 'not_covered', 'We hold no acquisition record for this spot.',
        `Our gazette records cover only selected major acquisitions, so this does not mean the land is free from acquisition. ${next}`)
    }
    return result('gazette', hit.d < 100 ? 'critical' : 'caution',
      `This spot falls inside the area we hold for: ${hit.r.purpose}.`,
      `The reference on file is ${hit.r.gazette_ref} (${hit.r.gazette_year}), centred about ${Math.round(hit.d)}m away with an approximate reach of ${hit.radius}m. The boundary is approximate, so confirm both the reference and the boundary. ${next}`)
  } catch (err) {
    return unavailable('gazette', err, next)
  }
}

async function checkFlood(lat: number, lng: number): Promise<CheckResult> {
  const next = 'Visit after heavy rain if you can, and ask neighbours how the area drains between June and October.'
  const source = 'Water history source: EC JRC/Google, 1984 to 2024. These satellites can miss short floods and flooded streets.'
  const [zoneRes, pastRes] = await Promise.allSettled([
    supabaseAdmin().rpc('check_flood_risk', { p_lat: lat, p_lng: lng }).then(({ data, error }) => {
      if (error) throw new Error(error.message)
      return data?.[0] as { risk_level: string; drainage_note: string | null } | undefined
    }),
    pastWaterDistance(lat, lng),
  ])
  for (const r of [zoneRes, pastRes]) if (r.status === 'rejected') console.error('[CHECK_FAIL] flood ::', r.reason)
  const zone = zoneRes.status === 'fulfilled' ? zoneRes.value : undefined
  const past = pastRes.status === 'fulfilled' ? pastRes.value : undefined // undefined: not checked, null: none seen

  const history = past === undefined ? ''
    : past === null ? 'Satellites have not recorded open water on or beside this spot since 1984.'
    : past === 0 ? 'Satellites have recorded open water on this spot at some point since 1984. It may have been a flood, a swamp, or land that was later filled.'
    : `Satellites have recorded open water about ${Math.round(past)}m away at some point since 1984.`
  const wet = typeof past === 'number'

  if (!zone && !wet) {
    if (zoneRes.status === 'rejected' && pastRes.status === 'rejected') return unavailable('flood', pastRes.reason, next)
    return result('flood', 'not_covered', past === null ? 'No past water seen from space, but we hold no flood zone record here.' : 'We hold no flood record for this spot.',
      `${history} This does not mean the land stays dry. ${next} ${past === null ? source : ''}`.trim())
  }
  const level = zone?.risk_level
  const status = level === 'high' || level === 'unbuildable' ? 'critical' : wet || level !== 'low' ? 'caution' : 'clear'
  return result('flood', status,
    zone ? `This spot is in ${level === 'unbuildable' ? 'an area marked unbuildable for flooding' : `a ${level} flood risk zone`}.` : past === 0 ? 'Water has covered this spot before.' : 'Water has been recorded right beside this spot.',
    `${history} ${zone ? `${zone.drainage_note || ''} The zone boundary is simplified and approximate.` : ''} ${next} ${history ? source : ''}`.replace(/\s+/g, ' ').trim())
}

async function checkFraud(lat: number, lng: number): Promise<CheckResult> {
  const next = 'Ask neighbours and a local lawyer about family claims and community levies.'
  try {
    const { data, error } = await supabaseAdmin().rpc('check_fraud_zones', { p_lat: lat, p_lng: lng, p_radius_metres: 500 })
    if (error) throw new Error(error.message)
    const flag = data?.[0]
    if (!flag) {
      return result('fraud', 'not_covered', 'We hold no dispute or fraud alert for this spot.',
        `Our alerts cover only some known hotspots, so this does not mean the area is free of disputes. ${next}`)
    }
    return result('fraud', flag.severity === 'high' ? 'critical' : 'caution',
      `${flag.flag_type === 'omo_onile' ? 'Known Omo Onile area' : flag.flag_type === 'disputed' ? 'Known boundary disputes' : 'Fraud alert'} recorded within about ${Math.max(50, Math.round(flag.distance_metres / 50) * 50)}m.`,
      `${flag.description || ''} ${next}`.trim())
  } catch (err) {
    return unavailable('fraud', err, next)
  }
}

/** Runs the four automated checks. Court and Land Use Charge are manual, for the Verified Report. */
export async function runAllChecks(lat: number, lng: number): Promise<CheckResult[]> {
  const [map, gazette, flood, fraud] = await Promise.all([
    checkMap(lat, lng), checkGazette(lat, lng), checkFlood(lat, lng), checkFraud(lat, lng),
  ])
  const manual = (id: string) => result(id, 'locked', 'Checked by hand in the Verified Report.', '')
  return [map, gazette, flood, manual('litigation'), manual('luc'), fraud]
}

/** Pass an empty `given` to title the report with the nearest place name. */
export async function buildPreview(lat: number, lng: number, given: string, confidence: ReportPreview['confidence']): Promise<ReportPreview> {
  const [checks, label] = await Promise.all([runAllChecks(lat, lng), given || placeName(lat, lng)])
  const automated = checks.filter(c => AUTOMATED.includes(c.id))
  return {
    lat, lng, confidence,
    location_label: label,
    reportId: `LLC-${randomUUID().slice(0, 8).toUpperCase()}`,
    generatedAt: new Date().toISOString(),
    concerns: automated.filter(c => c.status === 'caution' || c.status === 'critical').length,
    covered: automated.filter(c => c.status !== 'not_covered').length,
    checks: checks.map(c => c.status === 'not_covered' ? c : { ...c, status: 'locked', summary: '', details: '' }),
    sealed: seal({ lat, lng, label, checks }),
  }
}
