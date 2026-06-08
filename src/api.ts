const BASE = '/logseq-cli'

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`
    const body = (await res.json().catch(() => null)) as {
      error?: string
    } | null
    if (body?.error) detail = body.error
    throw new Error(detail)
  }
  return res.json() as Promise<T>
}

export interface SyncStatus {
  state: 'synced' | 'pending' | 'error'
  detail: unknown
  error?: string
}

export function getGraph(): Promise<{ name: string }> {
  return fetch(`${BASE}/graph`).then((r) => json(r))
}

export function getSyncStatus(): Promise<SyncStatus> {
  return fetch(`${BASE}/sync/status`).then((r) => json(r))
}

export function appendToJournal(
  content: string,
  page: string,
): Promise<{ id: unknown; page: string }> {
  return fetch(`${BASE}/journal/append`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content, page }),
  }).then((r) => json(r))
}
