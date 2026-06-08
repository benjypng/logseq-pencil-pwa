import './style.css'

import { appendToJournal, getSyncStatus } from './api'
import { installAuthGate } from './auth'
import { attachCapture } from './capture'
import { Diagnostics } from './diagnostics'
import { inkToLogseqImageMin } from './ink'
import { todayJournalTitle } from './journal'
import { InkRenderer } from './render'
import type { InkPoint, Stroke } from './types'

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id)
  if (!el) throw new Error(`missing element #${id}`)
  return el as T
}

installAuthGate()

const canvas = $<HTMLCanvasElement>('pad')
const wrap = $<HTMLElement>('canvas-wrap')
const ring = $<HTMLElement>('eraser-ring')
const renderer = new InkRenderer(canvas)
const diagnostics = new Diagnostics($('panel'))

const ERASER_RADIUS = 12

const state = {
  strokes: [] as Stroke[],
  active: null as Stroke | null,
  pointerType: '–',
  tool: 'draw' as 'draw' | 'erase',
  penOnly: true,
  pressureWidth: false,
  pressureLast: 0,
  pressureMin: Infinity,
  pressureMax: 0,
  coalescedTotal: 0,
  coalescedMoves: 0,
  coalescedLast: 0,
  tiltX: 0,
  tiltY: 0,
}

function recordPressure(p: InkPoint): void {
  state.pressureLast = p.pressure
  if (p.pressure < state.pressureMin) state.pressureMin = p.pressure
  if (p.pressure > state.pressureMax) state.pressureMax = p.pressure
}

function recordTilt(p: InkPoint): void {
  state.tiltX = p.tiltX
  state.tiltY = p.tiltY
}

function refresh(): void {
  diagnostics.update(state)
}

function setStatus(msg: string, kind: '' | 'ok' | 'err' = ''): void {
  const el = $('status')
  el.textContent = msg
  el.classList.toggle('ok', kind === 'ok')
  el.classList.toggle('err', kind === 'err')
}

function segDist2(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const vx = bx - ax
  const vy = by - ay
  const len2 = vx * vx + vy * vy
  let t = len2 ? ((px - ax) * vx + (py - ay) * vy) / len2 : 0
  t = Math.max(0, Math.min(1, t))
  const dx = px - (ax + t * vx)
  const dy = py - (ay + t * vy)
  return dx * dx + dy * dy
}

function strokeHit(
  stroke: Stroke,
  px: number,
  py: number,
  r2: number,
): boolean {
  if (stroke.length === 1) {
    const dx = stroke[0].x - px
    const dy = stroke[0].y - py
    return dx * dx + dy * dy <= r2
  }
  for (let i = 1; i < stroke.length; i++) {
    const a = stroke[i - 1]
    const b = stroke[i]
    if (segDist2(px, py, a.x, a.y, b.x, b.y) <= r2) return true
  }
  return false
}

function eraseAt(px: number, py: number): boolean {
  const r2 = ERASER_RADIUS * ERASER_RADIUS
  let removed = false
  for (let i = state.strokes.length - 1; i >= 0; i--) {
    if (strokeHit(state.strokes[i], px, py, r2)) {
      state.strokes.splice(i, 1)
      removed = true
    }
  }
  if (removed) setStatus(`Erased — ${state.strokes.length} stroke(s) left.`)
  return removed
}

attachCapture(canvas, {
  isPenOnly: () => state.penOnly,
  onStrokeStart(point, pointerType) {
    state.pointerType = pointerType
    if (state.tool === 'erase') {
      if (eraseAt(point.x, point.y)) renderer.redraw(state.strokes)
      refresh()
      return
    }
    state.active = [point]
    recordPressure(point)
    recordTilt(point)
    renderer.pressureWidth = state.pressureWidth
    renderer.beginLive()
    refresh()
  },
  onSamples(samples, coalescedCount) {
    state.coalescedTotal += coalescedCount
    state.coalescedMoves += 1
    state.coalescedLast = coalescedCount

    if (state.tool === 'erase') {
      let removed = false
      for (const p of samples) removed = eraseAt(p.x, p.y) || removed
      if (removed) renderer.redraw(state.strokes)
      refresh()
      return
    }

    if (!state.active) return
    for (const p of samples) {
      state.active.push(p)
      recordPressure(p)
      recordTilt(p)
    }
    renderer.drawNew(state.active)
    refresh()
  },
  onStrokeEnd() {
    if (state.tool === 'erase') return
    if (!state.active) return
    renderer.endLive(state.active)
    state.strokes.push(state.active)
    state.active = null
    refresh()
  },
})

function moveRing(e: PointerEvent): void {
  if (state.tool !== 'erase') return
  const rect = wrap.getBoundingClientRect()
  ring.style.left = `${e.clientX - rect.left}px`
  ring.style.top = `${e.clientY - rect.top}px`
  ring.hidden = false
}
canvas.addEventListener('pointermove', moveRing)
canvas.addEventListener('pointerdown', moveRing)
canvas.addEventListener('pointerleave', () => {
  ring.hidden = true
})

const toolDraw = $<HTMLButtonElement>('tool-draw')
const toolErase = $<HTMLButtonElement>('tool-erase')

function setTool(tool: 'draw' | 'erase'): void {
  state.tool = tool
  const erasing = tool === 'erase'
  canvas.classList.toggle('erasing', erasing)
  toolDraw.classList.toggle('active', !erasing)
  toolErase.classList.toggle('active', erasing)
  toolDraw.setAttribute('aria-pressed', String(!erasing))
  toolErase.setAttribute('aria-pressed', String(erasing))
  if (!erasing) ring.hidden = true
  setStatus(
    erasing ? 'Erase: drag the pen over a stroke to remove it.' : 'Draw mode.',
  )
}

toolDraw.addEventListener('click', () => setTool('draw'))
toolErase.addEventListener('click', () => setTool('erase'))

$('clear').addEventListener('click', () => {
  state.strokes = []
  state.active = null
  renderer.redraw(state.strokes)
  setStatus('Cleared.')
  refresh()
})

$('undo').addEventListener('click', () => {
  if (!state.strokes.length) {
    setStatus('Nothing to undo.')
    return
  }
  state.strokes.pop()
  renderer.redraw(state.strokes)
  setStatus('Removed last stroke.')
  refresh()
})

$('save').addEventListener('click', () => {
  renderer.redraw(state.strokes)
  setStatus(`Redrawn from ${state.strokes.length} stroke(s).`)
})

const penToggle = $<HTMLInputElement>('penOnly')
penToggle.checked = state.penOnly
penToggle.addEventListener('change', () => {
  state.penOnly = penToggle.checked
  setStatus(
    state.penOnly
      ? 'Pen only: on.'
      : 'Pen only: off (finger and palm accepted).',
  )
})

const pressureToggle = $<HTMLInputElement>('pressureWidth')
pressureToggle.checked = state.pressureWidth
pressureToggle.addEventListener('change', () => {
  state.pressureWidth = pressureToggle.checked
  renderer.pressureWidth = pressureToggle.checked
  setStatus(
    state.pressureWidth
      ? 'Pressure width: on (press Save to repaint existing ink).'
      : 'Pressure width: off.',
  )
})

const drawer = $('drawer')
const debugToggle = $<HTMLButtonElement>('debug-toggle')
debugToggle.addEventListener('click', () => {
  drawer.hidden = !drawer.hidden
  debugToggle.setAttribute('aria-expanded', String(!drawer.hidden))
  requestAnimationFrame(() => {
    renderer.resize()
    renderer.redraw(state.strokes)
  })
})

function showExport(block: string): void {
  $<HTMLTextAreaElement>('exportText').value = block
  $('exportSize').textContent =
    `${new TextEncoder().encode(block).length} bytes`
  $<HTMLImageElement>('exportImg').src = block.slice(
    block.indexOf('(') + 1,
    block.lastIndexOf(')'),
  )
}

$('copy').addEventListener('click', async () => {
  const out = $<HTMLTextAreaElement>('exportText')
  if (!out.value) {
    setStatus('Nothing to copy — send or export first.')
    return
  }
  try {
    await navigator.clipboard.writeText(out.value)
    setStatus('Copied to clipboard.', 'ok')
  } catch {
    out.select()
    document.execCommand('copy')
    setStatus('Copied (fallback).', 'ok')
  }
})

const sendBtn = $<HTMLButtonElement>('send')

function setSendState(cls: '' | 'sending' | 'ok' | 'err', label: string): void {
  sendBtn.classList.remove('sending', 'ok', 'err')
  if (cls) sendBtn.classList.add(cls)
  sendBtn.textContent = label
  sendBtn.disabled = cls === 'sending'
}

sendBtn.addEventListener('click', async () => {
  if (sendBtn.disabled) return

  const block = inkToLogseqImageMin(state.strokes)
  if (!block) {
    setStatus('Nothing to send — draw something first.', 'err')
    return
  }

  showExport(block)

  const page = todayJournalTitle()
  setSendState('sending', 'Sending…')
  setStatus(`Sending to ${page}…`)

  try {
    await appendToJournal(block, page)
    setSendState('ok', 'Sent ✓')
    setStatus(`Saved to ${page} ✓`, 'ok')
    state.strokes = []
    state.active = null
    renderer.redraw(state.strokes)
    refresh()
    window.setTimeout(() => setSendState('', 'Send to Logseq'), 1500)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    setSendState('err', 'Failed — retry')
    setStatus(
      `Send failed: ${message}. The block is in Debug → Last export.`,
      'err',
    )
    window.setTimeout(() => setSendState('', 'Send to Logseq'), 2500)
  }
})

const syncDot = $('sync')
async function pollSync(): Promise<void> {
  try {
    const { state: s } = await getSyncStatus()
    syncDot.classList.remove('synced', 'pending', 'error')
    syncDot.classList.add(s)
    syncDot.title = `Logseq sync: ${s}`
  } catch {
    syncDot.classList.remove('synced', 'pending')
    syncDot.classList.add('error')
    syncDot.title = 'Logseq sync: sidecar unreachable'
  }
}
pollSync()
window.setInterval(pollSync, 30_000)

document.addEventListener('selectstart', (e) => {
  const target = e.target as Element | null
  if (target && target.closest && target.closest('#exportText, #auth')) return
  e.preventDefault()
})

let resizeTimer: number | undefined
window.addEventListener('resize', () => {
  window.clearTimeout(resizeTimer)
  resizeTimer = window.setTimeout(() => {
    renderer.resize()
    renderer.redraw(state.strokes)
  }, 150)
})

refresh()
setStatus('Ready. Draw with the Pencil, then Send to Logseq.')
