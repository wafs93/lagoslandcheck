export type ReportTier = 'instant' | 'verified'

export const REPORT_PRICE_KOBO: Record<ReportTier, number> = {
  instant: 500000,
  verified: 5000000,
}

/** What was paid decides the report, never what the browser says was bought. */
export function tierFromAmount(kobo: unknown): ReportTier | null {
  if (kobo === REPORT_PRICE_KOBO.verified) return 'verified'
  if (kobo === REPORT_PRICE_KOBO.instant) return 'instant'
  return null
}

export function buildReportSignature(lat: number, lng: number): string {
  return `${Number(lat).toFixed(6)},${Number(lng).toFixed(6)}`
}
