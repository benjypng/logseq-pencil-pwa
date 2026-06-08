import { spawn } from 'bun'

const PORT = Number(process.env.SIDECAR_PORT ?? 12316)
const GRAPH = process.env.LOGSEQ_GRAPH
if (!GRAPH) {
  console.error(
    'LOGSEQ_GRAPH env var is required (set it in .env.development or your shell)',
  )
  process.exit(1)
}

async function runLogseq(args: string[]): Promise<unknown> {
  const proc = spawn(['logseq', ...args, '-g', GRAPH as string, '-o', 'json'], {
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ])
  if (exitCode !== 0) {
    throw new Error(
      `logseq ${args.join(' ')} exited ${exitCode}: ${stderr || stdout}`,
    )
  }
  const trimmed = stdout.trim()
  return trimmed ? JSON.parse(trimmed) : null
}

function ok(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    headers: { 'Content-Type': 'application/json' },
  })
}

function fail(status: number, message: string): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

Bun.serve({
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url)
    try {
      if (req.method === 'GET' && url.pathname === '/graph') {
        return ok({ name: GRAPH })
      }

      if (req.method === 'GET' && url.pathname === '/sync/status') {
        try {
          const raw = (await runLogseq(['sync', 'status'])) as {
            status?: string
            data?: {
              'ws-state'?: string
              'last-error'?: unknown
              'pending-local'?: number
              'pending-server'?: number
              'pending-asset'?: number
              'local-tx'?: number
              'remote-tx'?: number
            }
          } | null
          const d = raw?.data
          let state: 'synced' | 'pending' | 'error'
          if (
            !d ||
            raw?.status !== 'ok' ||
            d['last-error'] != null ||
            d['ws-state'] !== 'open'
          ) {
            state = 'error'
          } else if (
            (d['pending-local'] ?? 0) > 0 ||
            (d['pending-server'] ?? 0) > 0 ||
            (d['pending-asset'] ?? 0) > 0 ||
            d['local-tx'] !== d['remote-tx']
          ) {
            state = 'pending'
          } else {
            state = 'synced'
          }
          return ok({ state, detail: d ?? null })
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err)
          return ok({ state: 'error', detail: null, error: message })
        }
      }

      if (req.method === 'POST' && url.pathname === '/journal/append') {
        const { content, page } = (await req.json()) as {
          content?: string
          page?: string
        }
        if (!content) return fail(400, 'missing content')
        if (!page) return fail(400, 'missing page')
        const created = (await runLogseq([
          'upsert',
          'block',
          '--content',
          content,
          '--target-page',
          page,
        ])) as { data?: { result?: unknown[] } } | null
        const id = created?.data?.result?.[0] ?? null
        return ok({ id, page })
      }

      return fail(404, 'not found')
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      console.error(message)
      return fail(500, message)
    }
  },
})

console.log(
  `logseq sidecar listening on http://127.0.0.1:${PORT} (graph=${GRAPH})`,
)
