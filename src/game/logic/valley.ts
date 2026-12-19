import { FOREST_MARGIN, GATE_WIDTH, GATE_WIDTH_FENCED, PEN, TILE, VALLEY_LENGTH, VALLEY_WIDTH, type DayRecipe } from './config.ts'
import { seeded } from './rng.ts'
import { clamp, closestOnSegment, type Vec } from './vec.ts'

export interface Rock {
  x: number
  y: number
  r: number
}

export interface Patch {
  x: number
  y: number
  r: number
  quality: number
  /** The alpine meadow: best grass, earliest wolf. */
  prize: boolean
}

export interface Fence {
  a: Vec
  b: Vec
}

export interface Valley {
  width: number
  length: number
  cols: number
  rows: number
  /** Per tile: how good the grass is (0 none … 1 flower meadow). Fixed for the day. */
  quality: Float32Array
  /** Per tile: how much of it is left (1 full … 0 grazed). */
  grass: Float32Array
  rocks: Rock[]
  patches: Patch[]
  fences: Fence[]
  gate: { x0: number; x1: number; y: number }
  /** Inside the pen, where the flock is counted. */
  home: Vec
}

const TUFT_CHANCE = 0.035

function smooth(t: number): number {
  const c = Math.min(1, Math.max(0, t))
  return c * c * (3 - 2 * c)
}

/** Pen fences with a gate in the far side; the fence upgrade widens the gate and adds a funnel in front of it. */
export function penFences(fenced: boolean): { fences: Fence[]; gate: Valley['gate'] } {
  const mid = (PEN.x0 + PEN.x1) / 2
  const half = (fenced ? GATE_WIDTH_FENCED : GATE_WIDTH) / 2
  const gate = { x0: mid - half, x1: mid + half, y: PEN.y0 }
  const fences: Fence[] = [
    { a: { x: PEN.x0, y: PEN.y0 }, b: { x: gate.x0, y: PEN.y0 } },
    { a: { x: gate.x1, y: PEN.y0 }, b: { x: PEN.x1, y: PEN.y0 } },
    { a: { x: PEN.x0, y: PEN.y0 }, b: { x: PEN.x0, y: PEN.y1 } },
    { a: { x: PEN.x1, y: PEN.y0 }, b: { x: PEN.x1, y: PEN.y1 } },
    { a: { x: PEN.x0, y: PEN.y1 }, b: { x: PEN.x1, y: PEN.y1 } },
  ]
  if (fenced) {
    fences.push({ a: { x: gate.x0, y: PEN.y0 }, b: { x: gate.x0 - 9, y: PEN.y0 - 9 } })
    fences.push({ a: { x: gate.x1, y: PEN.y0 }, b: { x: gate.x1 + 9, y: PEN.y0 - 9 } })
  }
  return { fences, gate }
}

export function tileIndex(valley: Valley, x: number, y: number): number {
  const c = Math.floor(x / TILE)
  const r = Math.floor(y / TILE)
  if (c < 0 || r < 0 || c >= valley.cols || r >= valley.rows) return -1
  return r * valley.cols + c
}

/** Grass value at a point: quality times what is left. */
export function grassAt(valley: Valley, x: number, y: number): number {
  const i = tileIndex(valley, x, y)
  return i < 0 ? 0 : valley.quality[i] * valley.grass[i]
}

export function createValley(recipe: DayRecipe, seed: number, fenced: boolean): Valley {
  const rand = seeded(seed * 7919 + 17)
  const cols = VALLEY_WIDTH / TILE
  const rows = VALLEY_LENGTH / TILE
  const patches: Patch[] = [...recipe.patches, recipe.prize].map((p) => ({
    x: p.x + (rand() - 0.5) * 10,
    y: p.y + (rand() - 0.5) * 10,
    r: p.r,
    quality: p.quality,
    prize: p === recipe.prize,
  }))
  const { fences, gate } = penFences(fenced)
  const rocks: Rock[] = []
  for (let attempts = 0; rocks.length < recipe.rocks && attempts < 400; attempts++) {
    const rock = { x: FOREST_MARGIN + 6 + rand() * (VALLEY_WIDTH - 2 * FOREST_MARGIN - 12), y: FOREST_MARGIN + 6 + rand() * (PEN.y0 - 30 - FOREST_MARGIN), r: 1.2 + rand() * 2.2 }
    // Rocks stay off the middle of the meadows and apart, so the flock can always walk round them.
    const onPatch = patches.some((p) => Math.hypot(p.x - rock.x, p.y - rock.y) < p.r * 0.6)
    const crowded = rocks.some((o) => Math.hypot(o.x - rock.x, o.y - rock.y) < o.r + rock.r + 7)
    if (!onPatch && !crowded) rocks.push(rock)
  }
  const quality = new Float32Array(cols * rows)
  const grass = new Float32Array(cols * rows)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5) * TILE
      const y = (r + 0.5) * TILE
      const i = r * cols + c
      // A little noise so the base grass reads as tiles of meadow rather than a flat colour.
      let q = recipe.baseQuality * (0.7 + rand() * 0.6)
      // Scattered tufts of better grass pull single sheep off the line, so the flock spreads as it walks.
      if (rand() < TUFT_CHANCE) q = 0.3 + rand() * 0.25
      // Trampled near the pen.
      if (y > PEN.y0 - 14) q *= 0.5
      for (const p of patches) {
        const d = Math.hypot(x - p.x, y - p.y)
        q = Math.max(q, p.quality * smooth((p.r - d) / (p.r * 0.45)) * (0.85 + rand() * 0.15))
      }
      const inForest = x < FOREST_MARGIN || x > VALLEY_WIDTH - FOREST_MARGIN || y < FOREST_MARGIN
      const inPen = x > PEN.x0 && x < PEN.x1 && y > PEN.y0
      if (inForest || inPen) q = 0
      for (const rock of rocks) if (Math.hypot(x - rock.x, y - rock.y) < rock.r + 0.4) q = 0
      quality[i] = q
      grass[i] = 1
    }
  }
  return { width: VALLEY_WIDTH, length: VALLEY_LENGTH, cols, rows, quality, grass, rocks, patches, fences, gate, home: { x: (PEN.x0 + PEN.x1) / 2, y: (PEN.y0 + PEN.y1) / 2 } }
}

/** Keeps a round body out of rocks and fences and inside the valley (out of the forest unless `forest`). */
export function pushOut(valley: Valley, body: Vec, radius: number, forest: boolean): void {
  for (const rock of valley.rocks) {
    const dx = body.x - rock.x
    const dy = body.y - rock.y
    const d = Math.hypot(dx, dy)
    const min = rock.r + radius
    if (d < min && d > 1e-6) {
      body.x = rock.x + (dx / d) * min
      body.y = rock.y + (dy / d) * min
    }
  }
  for (const fence of valley.fences) {
    const c = closestOnSegment(body, fence.a, fence.b)
    const dx = body.x - c.x
    const dy = body.y - c.y
    const d = Math.hypot(dx, dy)
    if (d < radius && d > 1e-6) {
      body.x = c.x + (dx / d) * radius
      body.y = c.y + (dy / d) * radius
    }
  }
  const margin = forest ? 0.5 : FOREST_MARGIN
  body.x = clamp(body.x, margin, valley.width - margin)
  body.y = clamp(body.y, margin, valley.length - 1)
}
