import { GOOGLE_FONTS_IMPORT, fontBody, fontDisplay, fontMono, theme } from '@/lib/theme'

/** Top bar and shared page styles for the working pages (check, documents, report). */
export default function SiteNav({ note }: { note?: string }) {
  const link = { fontSize: 13, color: 'rgba(255,255,255,0.75)', textDecoration: 'none', fontWeight: 500, fontFamily: fontBody } as const
  return (
    <>
      <style>{`
        ${GOOGLE_FONTS_IMPORT}
        *{box-sizing:border-box;margin:0;padding:0}
        @keyframes spin{to{transform:rotate(360deg)}}
        @keyframes fadeUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}
        .appear{animation:fadeUp .4s ease both}
        .card{background:#fff;border-radius:4px;border:1px solid rgba(23,27,20,0.12);box-shadow:0 1px 8px rgba(15,43,34,0.05)}
        :focus-visible{outline:2px solid ${theme.gold};outline-offset:2px}
        .two-col{display:grid;grid-template-columns:1fr 1fr;gap:10px}
        @media(max-width:560px){.nav-wide{display:none!important}.two-col{grid-template-columns:1fr}}
        @media(prefers-reduced-motion:reduce){.appear{animation:none}}
      `}</style>
      <nav style={{ background: theme.inkGreen, padding: '0 1.25rem', minHeight: 60, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, position: 'sticky', top: 0, zIndex: 100 }}>
        <a href="/" style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none' }}>
          <svg width="30" height="30" viewBox="0 0 44 44" fill="none" aria-hidden="true">
            <path d="M22 3 L38 9 L38 26 C38 35 22 42 22 42 C22 42 6 35 6 26 L6 9 Z" fill={`${theme.gold}1A`} stroke={theme.gold} strokeWidth="2.5" strokeLinejoin="round" />
            <path d="M13 22 L19.5 29 L31 16" stroke={theme.gold} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span style={{ fontFamily: fontDisplay, fontWeight: 700, fontSize: 15, color: '#fff' }}>LagosLandCheck</span>
        </a>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1.1rem' }}>
          {note && <span className="nav-wide" style={{ fontSize: 11, color: theme.gold, fontFamily: fontMono }}>{note}</span>}
          <a href="/agent" style={link}>Check land</a>
          <a href="/documents" style={link}>Check documents</a>
          <a href="/contact" className="nav-wide" style={link}>Contact</a>
        </div>
      </nav>
    </>
  )
}
