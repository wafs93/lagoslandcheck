# LagosLandCheck

Pre-screening for land in Lagos: map and record checks on a spot, and an AI comparison of land documents.

## Stack
- **Next.js 16** (App Router) for pages and API routes
- **Supabase** (PostgreSQL + PostGIS) for land records and paid reports
- **OpenStreetMap** (Nominatim, Overpass) for address search, map data and maps, with no key
- **OpenAI Responses API** to read uploaded documents
- **Paystack** for payments, **Resend** for email, **Vercel** for hosting

## Getting Started

```bash
# 1. Install dependencies
npm install

# 2. Copy env template
cp .env.local.example .env.local
# Fill in your API keys in .env.local

# 3. Run the Supabase migration
# Go to your Supabase project → SQL Editor → run each file in supabase/migrations in order

# 4. Start dev server
npm run dev
```

## The checks

| Check | Source | How |
|---|---|---|
| Buildings, water, road access | OpenStreetMap | Automated |
| Gazette and acquisition | `gazette_acquisitions` table | Automated, each record uses its own radius |
| Flood | `flood_risk_zones` table, and JRC satellite water history 1984 to 2024 | Automated |
| Fraud zones and Omo Onile | `fraud_zones` table | Automated |
| Court litigation, Land Use Charge | Searched by hand | Verified Report, through `/admin/manual-checks` |

**Finding nothing is never a pass.** With no record for a spot, a check returns `not_covered` ("No data").

Unpaid visitors get a preview. The findings travel in an encrypted `sealed` token that only the server can open after Paystack confirms payment.

## Environment Variables

See `.env.local.example` for all required variables.

## Deployment

Push to GitHub → Vercel auto-deploys. Add env vars in Vercel dashboard.

## Disclaimer

LagosLandCheck is a pre-screening intelligence tool. It does not replace a physical Land Registry search by a licensed lawyer.
