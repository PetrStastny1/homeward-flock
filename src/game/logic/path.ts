import { FOREST_MARGIN, STREAM_HALF } from './config.ts'
import type { Valley } from './valley.ts'
import { closestOnSegment, type Vec } from './vec.ts'

/**
 * Walking paths for the shepherd round rocks and fences: A* on a 1 m grid, then string-pulled to a few
 * straight legs. Runs only when a new destination is set (a tap), so its cost does not touch the frame budget.
 */
const CELL = 1
/** Clearance kept from rocks and fences, metres (the shepherd's body plus a little room). */
const CLEARANCE = 0.9

interface Grid {
  cols: number
  rows: number
  blocked: Uint8Array
}

const grids = new WeakMap<Valley, Grid>()

function gridFor(valley: Valley): Grid {
  let grid = grids.get(valley)
  if (grid) return grid
  const cols = Math.ceil(valley.width / CELL)
  const rows = Math.ceil(valley.length / CELL)
  const blocked = new Uint8Array(cols * rows)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = { x: (c + 0.5) * CELL, y: (r + 0.5) * CELL }
      let b = p.x < FOREST_MARGIN || p.x > valley.width - FOREST_MARGIN || p.y > valley.length - 1
      for (const rock of valley.rocks) if (!b && Math.hypot(p.x - rock.x, p.y - rock.y) < rock.r + CLEARANCE) b = true
      for (const tree of valley.trees) if (!b && Math.hypot(p.x - tree.x, p.y - tree.y) < tree.r + CLEARANCE) b = true
      for (const bank of valley.water) {
        if (b) break
        const q = closestOnSegment(p, bank.a, bank.b)
        if (Math.hypot(p.x - q.x, p.y - q.y) < STREAM_HALF + CLEARANCE) b = true
      }
      // v1: the shepherd's paths go round the neighbour's cabbage (the sheep do not: that is the event).
      const field = valley.cabbage
      if (!b && field && p.x > field.x0 - 1.5 && p.x < field.x1 + 1.5 && p.y > field.y0 - 1.5 && p.y < field.y1 + 1.5) b = true
      for (const fence of valley.fences) {
        if (b) break
        const q = closestOnSegment(p, fence.a, fence.b)
        if (Math.hypot(p.x - q.x, p.y - q.y) < CLEARANCE) b = true
      }
      blocked[r * cols + c] = b ? 1 : 0
    }
  }
  grid = { cols, rows, blocked }
  grids.set(valley, grid)
  return grid
}

function cellOf(grid: Grid, p: Vec): number {
  const c = Math.min(grid.cols - 1, Math.max(0, Math.floor(p.x / CELL)))
  const r = Math.min(grid.rows - 1, Math.max(0, Math.floor(p.y / CELL)))
  return r * grid.cols + c
}

const centre = (grid: Grid, i: number): Vec => ({ x: ((i % grid.cols) + 0.5) * CELL, y: (Math.floor(i / grid.cols) + 0.5) * CELL })

/** Nearest walkable cell to `i` (breadth-first), for a tap on a rock or a fence. */
function nearestFree(grid: Grid, i: number): number {
  if (!grid.blocked[i]) return i
  const seen = new Uint8Array(grid.blocked.length)
  const queue = [i]
  seen[i] = 1
  for (let k = 0; k < queue.length; k++) {
    const cur = queue[k]
    if (!grid.blocked[cur]) return cur
    const c = cur % grid.cols
    for (const n of [cur - 1, cur + 1, cur - grid.cols, cur + grid.cols]) {
      if (n < 0 || n >= grid.blocked.length || seen[n]) continue
      if ((n === cur - 1 && c === 0) || (n === cur + 1 && c === grid.cols - 1)) continue
      seen[n] = 1
      queue.push(n)
    }
  }
  return i
}

/** True when a body can walk straight from a to b without touching a rock or a fence. */
export function clearLine(valley: Valley, a: Vec, b: Vec): boolean {
  const grid = gridFor(valley)
  const d = Math.hypot(b.x - a.x, b.y - a.y)
  const n = Math.ceil(d / (CELL * 0.5))
  for (let k = 1; k < n; k++) {
    const t = k / n
    if (grid.blocked[cellOf(grid, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })]) return false
  }
  return true
}

/** Where a tap at `p` actually sends the shepherd: the point itself, or the nearest walkable spot. */
export function walkable(valley: Valley, p: Vec): Vec {
  const grid = gridFor(valley)
  const i = cellOf(grid, p)
  if (!grid.blocked[i]) return { x: Math.min(valley.width - FOREST_MARGIN, Math.max(FOREST_MARGIN, p.x)), y: Math.min(valley.length - 1, Math.max(FOREST_MARGIN, p.y)) }
  return centre(grid, nearestFree(grid, i))
}

/** Waypoints from `from` to `to` (the last one is `to` itself, moved to walkable ground). Empty when already there. */
export function findPath(valley: Valley, from: Vec, to: Vec): Vec[] {
  const goal = walkable(valley, to)
  if (Math.hypot(goal.x - from.x, goal.y - from.y) < 0.3) return []
  if (clearLine(valley, from, goal)) return [goal]
  const grid = gridFor(valley)
  const start = nearestFree(grid, cellOf(grid, from))
  const end = cellOf(grid, goal)
  const total = grid.blocked.length
  const g = new Float32Array(total).fill(Infinity)
  const came = new Int32Array(total).fill(-1)
  const closed = new Uint8Array(total)
  // Binary heap of cells by f = g + h.
  const heap: number[] = []
  const f = new Float32Array(total)
  const h = (i: number) => {
    const dx = Math.abs((i % grid.cols) - (end % grid.cols))
    const dy = Math.abs(Math.floor(i / grid.cols) - Math.floor(end / grid.cols))
    return Math.max(dx, dy) + 0.414 * Math.min(dx, dy)
  }
  const push = (i: number) => {
    heap.push(i)
    let k = heap.length - 1
    while (k > 0) {
      const p = (k - 1) >> 1
      if (f[heap[p]] <= f[heap[k]]) break
      ;[heap[p], heap[k]] = [heap[k], heap[p]]
      k = p
    }
  }
  const pop = () => {
    const top = heap[0]
    const last = heap.pop()!
    if (heap.length) {
      heap[0] = last
      let k = 0
      for (;;) {
        const l = k * 2 + 1
        const r = l + 1
        let m = k
        if (l < heap.length && f[heap[l]] < f[heap[m]]) m = l
        if (r < heap.length && f[heap[r]] < f[heap[m]]) m = r
        if (m === k) break
        ;[heap[m], heap[k]] = [heap[k], heap[m]]
        k = m
      }
    }
    return top
  }
  g[start] = 0
  f[start] = h(start)
  push(start)
  let found = false
  while (heap.length) {
    const cur = pop()
    if (closed[cur]) continue
    if (cur === end) {
      found = true
      break
    }
    closed[cur] = 1
    const c = cur % grid.cols
    const r = Math.floor(cur / grid.cols)
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue
        const nc = c + dx
        const nr = r + dy
        if (nc < 0 || nr < 0 || nc >= grid.cols || nr >= grid.rows) continue
        const n = nr * grid.cols + nc
        if (grid.blocked[n] || closed[n]) continue
        // No cutting corners past a blocked cell.
        if (dx && dy && (grid.blocked[r * grid.cols + nc] || grid.blocked[nr * grid.cols + c])) continue
        const cost = g[cur] + (dx && dy ? 1.414 : 1)
        if (cost < g[n]) {
          g[n] = cost
          came[n] = cur
          f[n] = cost + h(n)
          push(n)
        }
      }
    }
  }
  if (!found) return [goal]
  const cells: Vec[] = []
  for (let i = end; i !== -1 && i !== start; i = came[i]) cells.push(centre(grid, i))
  cells.reverse()
  cells[cells.length - 1] = goal
  // String pulling: keep only the corners a straight walk cannot skip.
  const out: Vec[] = []
  let anchor = from
  let k = 0
  while (k < cells.length) {
    let far = k
    for (let j = cells.length - 1; j > k; j--) {
      if (clearLine(valley, anchor, cells[j])) {
        far = j
        break
      }
    }
    out.push(cells[far])
    anchor = cells[far]
    k = far + 1
  }
  return out
}
