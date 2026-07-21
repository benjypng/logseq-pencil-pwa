import type { InkPoint, Stroke } from './types'

export class InkRenderer {
  baseWidth = 2.4
  ink = '#1a1a2e'
  pressureWidth = false

  private ctx: CanvasRenderingContext2D
  private dpr = 1
  private drawnUpTo = 0

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('2D canvas context unavailable')
    this.ctx = ctx
    this.resize()
  }

  resize(): void {
    this.dpr = window.devicePixelRatio || 1
    const w = this.canvas.clientWidth
    const h = this.canvas.clientHeight
    this.canvas.width = Math.max(1, Math.round(w * this.dpr))
    this.canvas.height = Math.max(1, Math.round(h * this.dpr))
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    this.applyStyle()
  }

  private applyStyle(): void {
    this.ctx.strokeStyle = this.ink
    this.ctx.fillStyle = this.ink
    this.ctx.lineCap = 'round'
    this.ctx.lineJoin = 'round'
  }

  private clearAll(): void {
    this.ctx.save()
    this.ctx.setTransform(1, 0, 0, 1, 0, 0)
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    this.ctx.restore()
  }

  private widthFor(p: InkPoint): number {
    if (!this.pressureWidth) return this.baseWidth
    const pr = p.pressure > 0 ? p.pressure : 0.5
    return Math.max(0.5, this.baseWidth * (0.35 + 1.4 * pr))
  }

  private mid(a: InkPoint, b: InkPoint): { x: number; y: number } {
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  }

  private segment(stroke: Stroke, i: number): void {
    const a = stroke[i - 1]
    const b = stroke[i]
    const m1 =
      i >= 2 ? this.mid(stroke[i - 2], stroke[i - 1]) : { x: a.x, y: a.y }
    const m2 = this.mid(a, b)
    const ctx = this.ctx
    ctx.beginPath()
    ctx.moveTo(m1.x, m1.y)
    ctx.quadraticCurveTo(a.x, a.y, m2.x, m2.y)
    ctx.lineWidth = this.widthFor(b)
    ctx.stroke()
  }

  private dot(p: InkPoint): void {
    const ctx = this.ctx
    ctx.beginPath()
    ctx.arc(p.x, p.y, Math.max(0.5, this.widthFor(p) / 2), 0, Math.PI * 2)
    ctx.fill()
  }

  private closeStroke(stroke: Stroke): void {
    const n = stroke.length
    if (n < 2) return
    const last = stroke[n - 1]
    const m = this.mid(stroke[n - 2], last)
    const ctx = this.ctx
    ctx.beginPath()
    ctx.moveTo(m.x, m.y)
    ctx.lineTo(last.x, last.y)
    ctx.lineWidth = this.widthFor(last)
    ctx.stroke()
  }

  private drawStroke(stroke: Stroke): void {
    if (stroke.length === 1) {
      this.dot(stroke[0])
      return
    }
    for (let i = 1; i < stroke.length; i++) this.segment(stroke, i)
    this.closeStroke(stroke)
  }

  beginLive(): void {
    this.drawnUpTo = 0
  }

  drawNew(stroke: Stroke): void {
    for (let i = Math.max(1, this.drawnUpTo + 1); i < stroke.length; i++) {
      this.segment(stroke, i)
    }
    this.drawnUpTo = stroke.length - 1
  }

  endLive(stroke: Stroke): void {
    if (stroke.length === 1) {
      this.dot(stroke[0])
      return
    }
    this.closeStroke(stroke)
  }

  redraw(strokes: Stroke[]): void {
    this.clearAll()
    this.applyStyle()
    for (const s of strokes) this.drawStroke(s)
  }
}
