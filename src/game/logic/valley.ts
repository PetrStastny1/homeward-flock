import { BRIDGE_WIDTH, BRIDGES, CORE, FOREST_MARGIN, GATE_WIDTH, GATE_WIDTH_FENCED, PEN, SHORTCUT_BRIDGE, STREAM_HALF, STREAM_Y, TILE, VALLEY_LENGTH, VALLEY_WIDTH, WOODS, type DayRecipe, type PatchKind } from './config.ts'
import { isLevel, type Rect } from './level.ts'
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
  /** v1: what grows there (the prize is 'alpine'). */
  kind: PatchKind
}

/** v1 tile kinds (Valley.kind). */
export const KIND = { grass: 0, alpine: 1, clover: 2, herbs: 3, cabbage: 4 } as const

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
  /** Trunks of the woodland groves round the core: walk between them, not through them. */
  trees: Rock[]
  /** The stream's banks as centre-line segments (half width STREAM_HALF); the bridges are gaps in it. */
  water: Fence[]
  /** The stream's whole course, bridges included, for drawing. */
  streamLine: Vec[]
  bridges: Vec[]
  patches: Patch[]
  fences: Fence[]
  gate: { x0: number; x1: number; y: number }
  /** Inside the pen, where the flock is counted. */
  home: Vec
  /** v1: per tile, what grows there (KIND). */
  kind: Uint8Array
  /** v1: herb bunches the shepherd can pick. */
  herbs: Vec[]
  /** v1: the neighbour's cabbage field (sheep love it, the neighbour does not). */
  cabbage: Rect | null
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

export function createValley(recipe: DayRecipe, seed: number, fenced: boolean, bridge = false): Valley {
  const rand = seeded(seed * 7919 + 17)
  const cols = VALLEY_WIDTH / TILE
  const rows = VALLEY_LENGTH / TILE
  // v1 levels place their meadows exactly (the generator measured the walks); prototype days jitter them.
  const exact = isLevel(recipe)
  const source = recipe.prize ? [...recipe.patches, recipe.prize] : [...recipe.patches]
  const grazedBy: number[] = []
  const patches: Patch[] = source.map((p) => {
    grazedBy.push(p.grazed ?? 1)
    return {
      x: p.x + (exact ? 0 : (rand() - 0.5) * 10),
      y: p.y + (exact ? 0 : (rand() - 0.5) * 10),
      r: p.r,
      quality: p.quality,
      prize: p === recipe.prize,
      kind: p.kind ?? (p === recipe.prize ? 'alpine' : 'grass'),
    }
  })
  // The zones round the core come from their own generator, so the core plays exactly as tuned in v2.
  const zones = zonesFor(seed, bridge)
  grazedBy.push(...zones.patches.map(() => 1))
  patches.push(...zones.patches)
  const cabbage = exact ? recipe.cabbage : null
  const inCabbage = (x: number, y: number) => !!cabbage && x > cabbage.x0 && x < cabbage.x1 && y > cabbage.y0 && y < cabbage.y1
  const { fences, gate } = penFences(fenced)
  const rocks: Rock[] = []
  for (let attempts = 0; rocks.length < recipe.rocks && attempts < 400; attempts++) {
    const rock = { x: CORE.x + FOREST_MARGIN + 6 + rand() * (120 - 2 * FOREST_MARGIN - 12), y: CORE.y + FOREST_MARGIN + 6 + rand() * (PEN.y0 - CORE.y - 30 - FOREST_MARGIN), r: 1.2 + rand() * 2.2 }
    // Rocks stay off the middle of the meadows and apart, so the flock can always walk round them.
    const onPatch = patches.some((p) => Math.hypot(p.x - rock.x, p.y - rock.y) < p.r * (exact ? 1 : 0.6)) || (!!cabbage && rock.x > cabbage.x0 - 6 && rock.x < cabbage.x1 + 6 && rock.y > cabbage.y0 - 6 && rock.y < cabbage.y1 + 6)
    const crowded = rocks.some((o) => Math.hypot(o.x - rock.x, o.y - rock.y) < o.r + rock.r + 7)
    if (!onPatch && !crowded) rocks.push(rock)
  }
  rocks.push(...zones.outcrops)
  const quality = new Float32Array(cols * rows)
  const grass = new Float32Array(cols * rows)
  const kind = new Uint8Array(cols * rows)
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
      let left = 1
      let k: number = KIND.grass
      patches.forEach((p, pi) => {
        const d = Math.hypot(x - p.x, y - p.y)
        const v = p.quality * smooth((p.r - d) / (p.r * 0.45)) * (0.85 + rand() * 0.15)
        if (v > q) {
          q = v
          if (v > 0.25) {
            k = KIND[p.kind]
            left = grazedBy[pi]
          }
        }
      })
      if (inCabbage(x, y)) {
        q = 1.3
        k = KIND.cabbage
        left = 1
      }
      const inForest = x < FOREST_MARGIN || x > VALLEY_WIDTH - FOREST_MARGIN || y < FOREST_MARGIN
      const inPen = x > PEN.x0 && x < PEN.x1 && y > PEN.y0
      if (inForest || inPen) q = 0
      for (const rock of rocks) if (Math.hypot(x - rock.x, y - rock.y) < rock.r + 0.4) q = 0
      if (Math.abs(y - streamAt(x)) < STREAM_HALF + 0.6 && y < WOODS.y0) q = 0
      quality[i] = q
      grass[i] = q > 0 ? left : 1
      kind[i] = q > 0 ? k : KIND.grass
    }
  }
  const herbs = exact ? recipe.herbs.map((h) => ({ ...h })) : []
  const trees = cabbage ? zones.trees.filter((t) => !(t.x > cabbage.x0 - 2 && t.x < cabbage.x1 + 2 && t.y > cabbage.y0 - 2 && t.y < cabbage.y1 + 2)) : zones.trees
  return { width: VALLEY_WIDTH, length: VALLEY_LENGTH, cols, rows, quality, grass, rocks, trees, water: zones.water, streamLine: zones.streamLine, bridges: zones.bridges, patches, fences, gate, home: { x: (PEN.x0 + PEN.x1) / 2, y: (PEN.y0 + PEN.y1) / 2 }, kind, herbs, cabbage }
}

/** Centre line of the stream at x: a gentle meander across the top of the valley. */
export function streamAt(x: number): number {
  return STREAM_Y + Math.sin(x * 0.045) * 6 + Math.sin(x * 0.11 + 1.3) * 2.2
}

/**
 * The zones round the core: the stream with its bridges and the high pasture beyond, rocky outcrops and side
 * meadows left and right, and woodland groves on the old forest lines. Same for every day of one seed.
 */
function zonesFor(seed: number, bridge: boolean): { patches: Patch[]; outcrops: Rock[]; trees: Rock[]; water: Fence[]; streamLine: Vec[]; bridges: Vec[] } {
  const rand = seeded(seed * 104729 + 3)
  const W = VALLEY_WIDTH
  // v1: the shortcut bridge (a salaš building) is a third gap in the stream, straight above the pen.
  const crossings: readonly number[] = bridge ? [...BRIDGES, SHORTCUT_BRIDGE] : BRIDGES
  // Side meadows and the high pasture: worth a detour, never better than the day's best ordinary meadow.
  const patches: Patch[] = [
    { x: 20 + rand() * 6, y: 120 + rand() * 30, r: 11, quality: 0.75, prize: false, kind: 'grass' },
    { x: W - 20 - rand() * 6, y: 150 + rand() * 30, r: 11, quality: 0.75, prize: false, kind: 'grass' },
    { x: 60 + rand() * 80, y: 18, r: 10, quality: 0.9, prize: false, kind: 'grass' },
  ]
  // Rocky outcrops: tight clusters of big stones in the side zones and below the stream.
  const outcrops: Rock[] = []
  const centres = [
    { x: 22, y: 78 },
    { x: W - 24, y: 96 },
    { x: 18, y: 200 },
    { x: W - 18, y: 220 },
    { x: 100 + (rand() - 0.5) * 30, y: 16 },
  ]
  for (const c of centres) {
    const n = 3 + Math.floor(rand() * 3)
    for (let k = 0; k < n; k++) {
      const a = rand() * Math.PI * 2
      const d = k === 0 ? 0 : 2.5 + rand() * 2.5
      outcrops.push({ x: c.x + Math.cos(a) * d, y: c.y + Math.sin(a) * d, r: k === 0 ? 2.6 + rand() * 1.2 : 1.1 + rand() * 1.3 })
    }
  }
  // Groves on the old forest lines: trees in clumps with clearings between, so the zones stay reachable.
  const trees: Rock[] = []
  const grove = (x: number, y: number) => {
    const n = 3 + Math.floor(rand() * 4)
    for (let k = 0; k < n; k++) trees.push({ x: x + (rand() - 0.5) * 9, y: y + (rand() - 0.5) * 9, r: 0.55 })
  }
  for (let y = WOODS.y0 + 2; y < PEN.y0 - 26; y += 17 + rand() * 8) {
    grove(WOODS.x0 - 3 + (rand() - 0.5) * 4, y)
    grove(WOODS.x1 + 3 + (rand() - 0.5) * 4, y + 8)
  }
  for (let x = WOODS.x0; x < WOODS.x1; x += 18 + rand() * 8) if (!crossings.some((b) => Math.abs(b - x) < 9)) grove(x, WOODS.y0 - 4 + (rand() - 0.5) * 3)
  // Trunks stay out of every meadow.
  const clear = trees.filter((t) => !patches.some((p) => Math.hypot(p.x - t.x, p.y - t.y) < p.r + 1))
  // The stream: a polyline from forest to forest, cut at the bridges.
  const streamLine: Vec[] = []
  for (let x = 0; x <= W; x += 4) streamLine.push({ x, y: streamAt(x) })
  const water: Fence[] = []
  for (let i = 0; i + 1 < streamLine.length; i++) {
    const a = streamLine[i]
    const b = streamLine[i + 1]
    // v1 fix: a gap of one segment was narrower than the stream's clearance on both sides, so the bridges were
    // closed to everyone. Every segment that touches the bridge's span (plus a little) is left out.
    if (crossings.some((x) => Math.min(a.x, b.x) < x + BRIDGE_WIDTH / 2 + 1.2 && Math.max(a.x, b.x) > x - BRIDGE_WIDTH / 2 - 1.2)) continue
    water.push({ a, b })
  }
  const bridges = crossings.map((x) => ({ x, y: streamAt(x) }))
  return { patches, outcrops, trees: clear, water, streamLine, bridges }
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
  for (const tree of valley.trees) {
    const dx = body.x - tree.x
    const dy = body.y - tree.y
    const d = Math.hypot(dx, dy)
    const min = tree.r + radius
    if (d < min && d > 1e-6) {
      body.x = tree.x + (dx / d) * min
      body.y = tree.y + (dy / d) * min
    }
  }
  for (const bank of valley.water) {
    const c = closestOnSegment(body, bank.a, bank.b)
    const dx = body.x - c.x
    const dy = body.y - c.y
    const d = Math.hypot(dx, dy)
    const min = STREAM_HALF + radius
    if (d < min && d > 1e-6) {
      body.x = c.x + (dx / d) * min
      body.y = c.y + (dy / d) * min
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
