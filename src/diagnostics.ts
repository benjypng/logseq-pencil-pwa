import type { Stroke } from './types'

export interface Telemetry {
  pointerType: string
  strokes: Stroke[]
  active: Stroke | null
  pressureLast: number
  pressureMin: number
  pressureMax: number
  coalescedTotal: number
  coalescedMoves: number
  coalescedLast: number
  tiltX: number
  tiltY: number
}

const DASH = '–'

export class Diagnostics {
  private el: Record<string, HTMLElement> = {}

  constructor(root: ParentNode) {
    root.querySelectorAll<HTMLElement>('[data-field]').forEach((e) => {
      const key = e.dataset.field
      if (key) this.el[key] = e
    })
  }

  private set(field: string, value: string): void {
    const e = this.el[field]
    if (e) e.textContent = value
  }

  update(t: Telemetry): void {
    const strokeCount = t.strokes.length + (t.active ? 1 : 0)
    let points = 0
    for (const s of t.strokes) points += s.length
    if (t.active) points += t.active.length

    this.set('pointerType', t.pointerType)
    this.set('strokeCount', String(strokeCount))
    this.set('pointCount', String(points))

    this.set('pressureLast', t.pressureLast.toFixed(3))
    this.set(
      'pressureMin',
      t.pressureMin === Infinity ? DASH : t.pressureMin.toFixed(3),
    )
    this.set('pressureMax', t.pressureMax.toFixed(3))

    this.set(
      'coalescedAvg',
      t.coalescedMoves
        ? (t.coalescedTotal / t.coalescedMoves).toFixed(2)
        : DASH,
    )
    this.set('coalescedLast', t.coalescedMoves ? String(t.coalescedLast) : DASH)

    this.set('tiltX', `${t.tiltX}°`)
    this.set('tiltY', `${t.tiltY}°`)

    this.set(
      'sampleRate',
      sampleRate(t.active ?? t.strokes[t.strokes.length - 1]),
    )
  }
}

function sampleRate(stroke: Stroke | undefined): string {
  if (!stroke || stroke.length < 2) return DASH
  const dt = (stroke[stroke.length - 1].timeStamp - stroke[0].timeStamp) / 1000
  if (dt <= 0) return DASH
  return `${Math.round((stroke.length - 1) / dt)} Hz`
}
