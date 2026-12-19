/** World plane: x to the right, y towards the camera (the pen is at the bottom, the far meadows at the top). Units are metres. */
export interface Vec {
  x: number
  y: number
}

export function dist(a: Vec, b: Vec): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

/** Closest point to `p` on the segment a–b. */
export function closestOnSegment(p: Vec, a: Vec, b: Vec): Vec {
  const abx = b.x - a.x
  const aby = b.y - a.y
  const t = clamp(((p.x - a.x) * abx + (p.y - a.y) * aby) / (abx * abx + aby * aby), 0, 1)
  return { x: a.x + abx * t, y: a.y + aby * t }
}
