/**
 * Maps that need no billing. The street map is OpenStreetMap and always works.
 * A satellite picture appears as well once NEXT_PUBLIC_MAPBOX_TOKEN is set.
 */
const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN || ''

export function satelliteImageUrl(lat: number, lng: number, w = 640, h = 360): string {
  if (!TOKEN || !lat || !lng) return ''
  return `https://api.mapbox.com/styles/v1/mapbox/satellite-streets-v12/static/pin-s+C25B45(${lng},${lat})/${lng},${lat},17.5,0/${w}x${h}@2x?access_token=${TOKEN}`
}

export function streetMapUrl(lat: number, lng: number, span = 0.003): string {
  const box = [lng - span, lat - span * 0.6, lng + span, lat + span * 0.6].map(n => n.toFixed(6)).join('%2C')
  return `https://www.openstreetmap.org/export/embed.html?bbox=${box}&layer=mapnik&marker=${lat.toFixed(6)}%2C${lng.toFixed(6)}`
}

export const satelliteLink = (lat: number, lng: number) => `https://www.google.com/maps/@?api=1&map_action=map&center=${lat}%2C${lng}&zoom=19&basemap=satellite`
