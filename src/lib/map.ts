/** The street map (StreetMap.tsx) needs no key. A satellite picture appears too once NEXT_PUBLIC_MAPBOX_TOKEN is set. */
const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN || ''

export function satelliteImageUrl(lat: number, lng: number, w = 640, h = 360): string {
  if (!TOKEN || !lat || !lng) return ''
  return `https://api.mapbox.com/styles/v1/mapbox/satellite-streets-v12/static/pin-s+C25B45(${lng},${lat})/${lng},${lat},17.5,0/${w}x${h}@2x?access_token=${TOKEN}`
}

export const satelliteLink = (lat: number, lng: number) => `https://www.google.com/maps/@?api=1&map_action=map&center=${lat}%2C${lng}&zoom=19&basemap=satellite`
