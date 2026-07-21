import { createHandler } from './core'
import { describe, expect, test } from 'bun:test'

type Call = string[]

function makeHandler(respond: (args: string[]) => unknown | Promise<unknown>): {
  handler: (req: Request) => Promise<Response>
  calls: Call[]
} {
  const calls: Call[] = []
  const handler = createHandler({
    graph: 'test-graph',
    runLogseq: async (args: string[]) => {
      calls.push(args)
      return respond(args)
    },
  })
  return { handler, calls }
}

const post = (path: string, body: unknown) =>
  new Request(`http://localhost${path}`, {
    method: 'POST',
    body: JSON.stringify(body),
  })

describe('GET /graph', () => {
  test('returns the configured graph name', async () => {
    const { handler } = makeHandler(() => null)
    const res = await handler(new Request('http://localhost/graph'))
    expect(await res.json()).toEqual({ name: 'test-graph' })
  })
})

describe('GET /sync/status', () => {
  const baseDetail = {
    'ws-state': 'open',
    'last-error': null,
    'pending-local': 0,
    'pending-server': 0,
    'pending-asset': 0,
    'local-tx': 7,
    'remote-tx': 7,
  }

  test('reports synced when connected with nothing pending', async () => {
    const { handler } = makeHandler(() => ({
      status: 'ok',
      data: baseDetail,
    }))
    const res = await handler(new Request('http://localhost/sync/status'))
    const body = (await res.json()) as { state: string }
    expect(body.state).toBe('synced')
  })

  test('reports pending when local and remote tx diverge', async () => {
    const { handler } = makeHandler(() => ({
      status: 'ok',
      data: { ...baseDetail, 'local-tx': 8 },
    }))
    const res = await handler(new Request('http://localhost/sync/status'))
    const body = (await res.json()) as { state: string }
    expect(body.state).toBe('pending')
  })

  test('reports error when the websocket is not open', async () => {
    const { handler } = makeHandler(() => ({
      status: 'ok',
      data: { ...baseDetail, 'ws-state': 'closed' },
    }))
    const res = await handler(new Request('http://localhost/sync/status'))
    const body = (await res.json()) as { state: string }
    expect(body.state).toBe('error')
  })

  test('reports error when the CLI fails', async () => {
    const { handler } = makeHandler(() => {
      throw new Error('cli exploded')
    })
    const res = await handler(new Request('http://localhost/sync/status'))
    const body = (await res.json()) as { state: string; error: string }
    expect(res.status).toBe(200)
    expect(body.state).toBe('error')
    expect(body.error).toContain('cli exploded')
  })
})

describe('POST /journal/append', () => {
  test('upserts a block on the target page and returns its id', async () => {
    const { handler, calls } = makeHandler(() => ({
      status: 'ok',
      data: { result: [42] },
    }))
    const res = await handler(
      post('/journal/append', { content: 'hello', page: 'Jul 21st, 2026' }),
    )
    expect(await res.json()).toEqual({ id: 42, page: 'Jul 21st, 2026' })
    expect(calls).toEqual([
      [
        'upsert',
        'block',
        '--content',
        'hello',
        '--target-page',
        'Jul 21st, 2026',
      ],
    ])
  })

  test('rejects a missing content field', async () => {
    const { handler, calls } = makeHandler(() => null)
    const res = await handler(
      post('/journal/append', { page: 'Jul 21st, 2026' }),
    )
    expect(res.status).toBe(400)
    expect(calls).toHaveLength(0)
  })

  test('rejects a missing page field', async () => {
    const { handler, calls } = makeHandler(() => null)
    const res = await handler(post('/journal/append', { content: 'hello' }))
    expect(res.status).toBe(400)
    expect(calls).toHaveLength(0)
  })
})

describe('fallthrough', () => {
  test('returns 404 for unknown routes', async () => {
    const { handler } = makeHandler(() => null)
    const res = await handler(new Request('http://localhost/nope'))
    expect(res.status).toBe(404)
  })

  test('maps handler failures to 500', async () => {
    const { handler } = makeHandler(() => {
      throw new Error('boom')
    })
    const res = await handler(
      post('/journal/append', { content: 'x', page: 'y' }),
    )
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: expect.stringContaining('boom') })
  })
})
