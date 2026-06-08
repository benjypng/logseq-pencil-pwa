import type { InkPoint } from './types'

export interface CaptureCallbacks {
  isPenOnly(): boolean
  onStrokeStart(point: InkPoint, pointerType: string): void
  onSamples(samples: InkPoint[], coalescedCount: number): void
  onStrokeEnd(): void
}

export function attachCapture(
  canvas: HTMLCanvasElement,
  cb: CaptureCallbacks,
): void {
  let activeId: number | null = null

  function attempt(fn: () => void): void {
    try {
      fn()
    } catch {
      return
    }
  }

  function toPoint(e: PointerEvent): InkPoint {
    const rect = canvas.getBoundingClientRect()
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      pressure: e.pressure,
      timeStamp: e.timeStamp,
      tiltX: e.tiltX,
      tiltY: e.tiltY,
    }
  }

  function finalize(): void {
    if (activeId === null) return
    const id = activeId
    attempt(() => canvas.releasePointerCapture(id))
    activeId = null
    cb.onStrokeEnd()
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (cb.isPenOnly() && e.pointerType !== 'pen') return
    if (activeId !== null) finalize()
    activeId = e.pointerId
    attempt(() => canvas.setPointerCapture(e.pointerId))
    e.preventDefault()
    cb.onStrokeStart(toPoint(e), e.pointerType)
  })

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== activeId) return
    e.preventDefault()
    const coalesced =
      typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : []
    const list = coalesced.length ? coalesced : [e]
    cb.onSamples(list.map(toPoint), list.length)
  })

  function end(e: PointerEvent): void {
    if (e.pointerId !== activeId) return
    e.preventDefault()
    finalize()
  }

  canvas.addEventListener('pointerup', end)
  canvas.addEventListener('pointercancel', end)
  canvas.addEventListener('lostpointercapture', (e) => {
    if (e.pointerId === activeId) finalize()
  })

  const swallowTouch = (e: TouchEvent) => e.preventDefault()
  canvas.addEventListener('touchstart', swallowTouch, { passive: false })
  canvas.addEventListener('touchmove', swallowTouch, { passive: false })
  canvas.addEventListener('touchend', swallowTouch, { passive: false })
}
