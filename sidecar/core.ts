export type RunLogseq = (args: string[]) => Promise<unknown>

export interface HandlerDeps {
  graph: string
  runLogseq: RunLogseq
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

export function createHandler({ graph, runLogseq }: HandlerDeps) {
  return async function handle(req: Request): Promise<Response> {
    const url = new URL(req.url)
    try {
      if (req.method === 'GET' && url.pathname === '/graph') {
        return ok({ name: graph })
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
  }
}
