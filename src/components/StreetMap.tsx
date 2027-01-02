'use client'

import { useEffect, useRef } from 'react'
import 'leaflet/dist/leaflet.css'

export default function StreetMap({ lat, lng }: { lat: number; lng: number }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let map: import('leaflet').Map | undefined
    let gone = false
    import('leaflet').then(({ default: L }) => {
      if (gone || !box.current) return
      // Scrolling the page must not zoom the map by accident.
      map = L.map(box.current, { scrollWheelZoom: false }).setView([lat, lng], 17)
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map)
      L.circleMarker([lat, lng], { radius: 9, color: '#fff', weight: 3, fillColor: '#C25B45', fillOpacity: 1 }).addTo(map)
    })
    return () => { gone = true; map?.remove() }
  }, [lat, lng])
  // zIndex keeps the map's own layers under the sticky top bar.
  return <div ref={box} role="region" aria-label={`Map of ${lat.toFixed(5)}, ${lng.toFixed(5)}`} style={{ height: 300, background: '#EDE6D3', position: 'relative', zIndex: 0 }} />
}
