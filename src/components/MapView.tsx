'use client'

import { useState } from 'react'
import { satelliteImageUrl, satelliteLink, streetMapUrl } from '@/lib/map'
import { fontMono, theme } from '@/lib/theme'

export default function MapView({ lat, lng }: { lat: number; lng: number }) {
  const satellite = satelliteImageUrl(lat, lng, 680, 300)
  const [failed, setFailed] = useState(false)
  const [tab, setTab] = useState<'satellite' | 'map'>(satellite ? 'satellite' : 'map')
  const showSatellite = satellite && !failed
  const active = showSatellite ? tab : 'map'
  const tabStyle = (on: boolean) => ({
    padding: '11px 14px', background: on ? 'rgba(255,255,255,0.1)' : 'transparent', border: 'none',
    borderBottom: `2px solid ${on ? theme.gold : 'transparent'}`, color: on ? '#fff' : 'rgba(255,255,255,0.65)',
    fontSize: 12, fontFamily: fontMono, cursor: 'pointer',
  })
  return (
    <div className="appear card" style={{ marginBottom: '1rem', overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', background: theme.inkGreenDeep }}>
        {showSatellite && <button type="button" aria-pressed={active === 'satellite'} onClick={() => setTab('satellite')} style={tabStyle(active === 'satellite')}>Satellite</button>}
        <button type="button" aria-pressed={active === 'map'} onClick={() => setTab('map')} style={tabStyle(active === 'map')}>Map</button>
        <a href={satelliteLink(lat, lng)} target="_blank" rel="noopener noreferrer"
          style={{ marginLeft: 'auto', padding: '11px 14px', color: theme.gold, fontSize: 12, fontFamily: fontMono, textDecoration: 'none' }}>
          Open satellite view ↗
        </a>
      </div>
      {active === 'satellite'
        ? <img src={satellite} alt={`Satellite view of ${lat.toFixed(5)}, ${lng.toFixed(5)}`} onError={() => setFailed(true)} style={{ width: '100%', height: 300, objectFit: 'cover', display: 'block' }} />
        : <iframe src={streetMapUrl(lat, lng)} title={`Map of ${lat.toFixed(5)}, ${lng.toFixed(5)}`} loading="lazy" style={{ width: '100%', height: 300, border: 0, display: 'block' }} />}
    </div>
  )
}
