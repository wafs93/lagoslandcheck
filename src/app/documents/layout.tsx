import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Check land documents | LagosLandCheck',
  description: 'Upload photos of a Lagos survey plan, C of O or deed. AI reads them, compares the names, sizes and numbers, and places the plan on the map.',
}

export default function Layout({ children }: { children: React.ReactNode }) { return children }
