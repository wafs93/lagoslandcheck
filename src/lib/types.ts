// 'not_covered' means we hold no data for this spot. It is never a pass.
export type CheckStatus = 'clear' | 'caution' | 'critical' | 'not_covered' | 'locked' | 'pending'

export interface CheckResult {
  id: string
  name: string
  status: CheckStatus
  summary: string
  details: string
}

// What an unpaid visitor may see: which checks have data and how many raised a
// concern, never the findings. `sealed` holds the encrypted findings.
export interface ReportPreview {
  lat: number
  lng: number
  location_label: string
  confidence: 'high' | 'medium' | 'low'
  reportId: string
  generatedAt: string
  concerns: number
  covered: number
  checks: CheckResult[]
  sealed: string
}
