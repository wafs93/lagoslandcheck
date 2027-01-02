export const maxDuration = 120

import { NextRequest, NextResponse } from 'next/server'
import { Upload, readDocuments } from '@/lib/documents'
import { limit } from '@/lib/rate-limit'

const MAX_FILES = 6
const MAX_BYTES = 4_200_000 // Vercel refuses request bodies over 4.5 MB.

/** Trusts the file's own bytes, not its name. */
function sniff(b: Buffer): string | null {
  if (b.subarray(0, 4).toString('latin1') === '%PDF') return 'application/pdf'
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'image/png'
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp'
  return null
}

export async function POST(req: NextRequest) {
  if (Number(req.headers.get('content-length') || 0) > MAX_BYTES + 100_000) {
    return NextResponse.json({ error: 'Those files are too large together. Try fewer files, or photos instead of a PDF.' }, { status: 413 })
  }
  const blocked = await limit(req, 'documents', 5, 86400)
  if (blocked) return NextResponse.json({ error: 'You have reached today\'s limit of 5 document checks. Please come back tomorrow.' }, { status: 429 })
  try {
    const form = await req.formData()
    const files = form.getAll('files').filter((f): f is File => f instanceof File && f.size > 0)
    if (!files.length || files.length > MAX_FILES) return NextResponse.json({ error: `Add between 1 and ${MAX_FILES} files.` }, { status: 400 })
    if (files.reduce((n, f) => n + f.size, 0) > MAX_BYTES) return NextResponse.json({ error: 'Those files are too large together. Try fewer files.' }, { status: 413 })

    const uploads: Upload[] = []
    for (const f of files) {
      const bytes = Buffer.from(await f.arrayBuffer())
      const mime = sniff(bytes)
      if (!mime) return NextResponse.json({ error: `We cannot read "${f.name.slice(0, 60)}". Use a photo or a PDF.` }, { status: 400 })
      uploads.push({ name: f.name, mime, base64: bytes.toString('base64') })
    }
    const seller = form.get('seller')
    const result = await readDocuments(uploads, typeof seller === 'string' ? seller.slice(0, 150) : '')
    if (!result.documents.length) return NextResponse.json({ error: 'We could not find a land document in those files. Try a clearer photo of the whole page.' }, { status: 422 })
    return NextResponse.json(result)
  } catch (err) {
    console.error('[DOCUMENTS_ERROR]', err instanceof Error ? err.message : 'unknown')
    return NextResponse.json({ error: 'We could not read the documents just now. Please try again in a minute.' }, { status: 502 })
  }
}
