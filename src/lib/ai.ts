/** Thin client for the OpenAI Responses API with strict JSON output. Server only. */
export const FAST_MODEL = process.env.OPENAI_FAST_MODEL || 'gpt-6-luna'
export const DOCUMENT_MODEL = process.env.OPENAI_DOCUMENT_MODEL || 'gpt-6-sol'

export type AiPart =
  | { type: 'input_text'; text: string }
  | { type: 'input_image'; image_url: string; detail: 'high' }
  | { type: 'input_file'; filename: string; file_data: string }

interface AskArgs {
  model: string
  instructions: string
  content: AiPart[]
  schema?: { name: string; schema: object }
  effort?: 'none' | 'low' | 'medium'
  maxTokens?: number
  timeoutMs?: number
}

export async function ask(args: AskArgs): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) throw new Error('OPENAI_API_KEY not configured')
  const res = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: args.model,
      instructions: args.instructions,
      input: [{ role: 'user', content: args.content }],
      reasoning: { effort: args.effort || 'none' },
      max_output_tokens: args.maxTokens || 800,
      store: false,
      ...(args.schema ? { text: { format: { type: 'json_schema', strict: true, ...args.schema } } } : {}),
    }),
    signal: AbortSignal.timeout(args.timeoutMs || 20000),
  })
  const json = await res.json().catch(() => null)
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${json?.error?.message || 'request failed'}`)
  if (json?.status === 'incomplete') throw new Error(`OpenAI reply cut short: ${json.incomplete_details?.reason}`)
  const text = (json?.output || [])
    .flatMap((o: { content?: { type: string; text?: string }[] }) => o.content || [])
    .filter((c: { type: string }) => c.type === 'output_text')
    .map((c: { text?: string }) => c.text || '')
    .join('')
  if (!text) throw new Error('OpenAI returned no text')
  return text
}
