export interface Pt {
  x: number
  y: number
}

type Strokes = readonly (readonly Pt[])[]

export interface InkOpts {
  precision?: number
  stroke?: string
  strokeWidth?: number
  simplifyEpsilon?: number
  relative?: boolean
  roundCaps?: boolean
  useViewBox?: boolean
  pad?: number
}

type Fmt = (n: number) => string

class PathWriter {
  fmt: Fmt
  out: string
  prev: string | null

  constructor(fmt: Fmt) {
    this.fmt = fmt
    this.out = ''
    this.prev = null
  }

  cmd(c: string): this {
    this.out += c
    this.prev = null
    return this
  }

  num(n: number): this {
    const s = this.fmt(n)
    if (this.prev !== null) {
      const noSep = s[0] === '-' || (s[0] === '.' && this.prev.includes('.'))
      if (!noSep) this.out += ','
    }
    this.out += s
    this.prev = s
    return this
  }
}

export function serialiseInkToSvg(
  strokes: Strokes,
  opts: InkOpts = {},
): string {
  const {
    precision = 0,
    stroke = '#1a1a2e',
    strokeWidth = 2.4,
    simplifyEpsilon = 1,
    relative = true,
    roundCaps = true,
    useViewBox = false,
    pad = 4,
  } = opts

  const factor = Math.pow(10, precision)
  const round = (n: number): number => {
    const v = Math.round(n * factor) / factor
    return Object.is(v, -0) ? 0 : v
  }
  const fmt: Fmt = (n) => {
    const s = String(round(n))
    if (s.startsWith('0.')) return s.slice(1)
    if (s.startsWith('-0.')) return '-' + s.slice(2)
    return s
  }

  const cleaned = strokes
    .map((s) => (simplifyEpsilon > 0 ? rdp(s, simplifyEpsilon) : s.slice()))
    .filter((s) => s.length > 0)
  if (cleaned.length === 0) return ''

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  for (const s of cleaned)
    for (const p of s) {
      if (p.x < minX) minX = p.x
      if (p.y < minY) minY = p.y
      if (p.x > maxX) maxX = p.x
      if (p.y > maxY) maxY = p.y
    }

  const ox = useViewBox ? 0 : minX - pad
  const oy = useViewBox ? 0 : minY - pad
  const shifted = cleaned.map((s) =>
    s.map((p) => ({ x: p.x - ox, y: p.y - oy })),
  )

  const w = round(maxX - minX + pad * 2)
  const h = round(maxY - minY + pad * 2)

  const d = shifted.map((s) => strokeToSubpath(s)).join('')

  const caps = roundCaps
    ? ` stroke-linecap='round' stroke-linejoin='round'`
    : ''
  const vb = useViewBox
    ? ` viewBox='${fmt(minX - pad)} ${fmt(minY - pad)} ${w} ${h}'`
    : ''

  return (
    `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'${vb}>` +
    `<path fill='none' stroke='${stroke}' stroke-width='${strokeWidth}'${caps} d='${d}'/>` +
    `</svg>`
  )

  function strokeToSubpath(points: readonly Pt[]): string {
    const writer = new PathWriter(fmt)
    if (points.length === 1) {
      const p = points[0]
      writer.cmd('M').num(p.x).num(p.y).cmd('l').num(0).num(0)
      return writer.out
    }
    if (points.length === 2) {
      const [a, b] = points
      writer.cmd('M').num(a.x).num(a.y)
      if (relative)
        writer
          .cmd('l')
          .num(b.x - a.x)
          .num(b.y - a.y)
      else writer.cmd('L').num(b.x).num(b.y)
      return writer.out
    }

    let curX = round(points[0].x),
      curY = round(points[0].y)
    writer.cmd('M').num(curX).num(curY)
    writer.cmd(relative ? 'c' : 'C')
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i - 1] || points[i]
      const p1 = points[i]
      const p2 = points[i + 1]
      const p3 = points[i + 2] || p2
      const c1x = round(p1.x + (p2.x - p0.x) / 6)
      const c1y = round(p1.y + (p2.y - p0.y) / 6)
      const c2x = round(p2.x - (p3.x - p1.x) / 6)
      const c2y = round(p2.y - (p3.y - p1.y) / 6)
      const ex = round(p2.x),
        ey = round(p2.y)
      if (relative) {
        writer
          .num(c1x - curX)
          .num(c1y - curY)
          .num(c2x - curX)
          .num(c2y - curY)
          .num(ex - curX)
          .num(ey - curY)
      } else {
        writer.num(c1x).num(c1y).num(c2x).num(c2y).num(ex).num(ey)
      }
      curX = ex
      curY = ey
    }
    return writer.out
  }
}

export function rdp<T extends Pt>(points: readonly T[], epsilon: number): T[] {
  if (points.length < 3) return points.slice()
  const sqEps = epsilon * epsilon
  const keep: boolean[] = new Array(points.length).fill(false)
  keep[0] = keep[points.length - 1] = true
  const stack: [number, number][] = [[0, points.length - 1]]
  while (stack.length) {
    const [start, end] = stack.pop()!
    const a = points[start],
      b = points[end]
    const dx = b.x - a.x,
      dy = b.y - a.y
    const len = dx * dx + dy * dy
    let maxSq = 0,
      index = -1
    for (let i = start + 1; i < end; i++) {
      const p = points[i]
      let t = len ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / len : 0
      t = Math.max(0, Math.min(1, t))
      const ddx = p.x - (a.x + t * dx),
        ddy = p.y - (a.y + t * dy)
      const sq = ddx * ddx + ddy * ddy
      if (sq > maxSq) {
        maxSq = sq
        index = i
      }
    }
    if (maxSq > sqEps && index !== -1) {
      keep[index] = true
      stack.push([start, index], [index, end])
    }
  }
  return points.filter((_, i) => keep[i])
}

export function svgToDataUri(svg: string): string {
  const bytes = new TextEncoder().encode(svg)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return `data:image/svg+xml;base64,${btoa(binary)}`
}

export function svgToDataUriMin(svg: string): string {
  const encoded = svg
    .replace(/%/g, '%25')
    .replace(/#/g, '%23')
    .replace(/</g, '%3C')
    .replace(/>/g, '%3E')
    .replace(/ /g, '%20')
  return `data:image/svg+xml,${encoded}`
}

export function inkToLogseqImage(strokes: Strokes, opts: InkOpts = {}): string {
  const svg = serialiseInkToSvg(strokes, opts)
  return svg ? `![](${svgToDataUri(svg)})` : ''
}

export function inkToLogseqImageMin(
  strokes: Strokes,
  opts: InkOpts = {},
): string {
  const svg = serialiseInkToSvg(strokes, opts)
  return svg ? `![](${svgToDataUriMin(svg)})` : ''
}
