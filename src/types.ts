export interface InkPoint {
  x: number
  y: number
  pressure: number
  timeStamp: number
  tiltX: number
  tiltY: number
}

export type Stroke = InkPoint[]
