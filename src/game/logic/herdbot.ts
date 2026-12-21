import { HERD_PRESSURE, WOODS } from './config.ts'
import type { DayInput, DayState } from './day.ts'
import { streamAt } from './valley.ts'
import type { Vec } from './vec.ts'

/**
 * A plain herding player for the level checks and the tests: chases a wolf that is after the sheep (and whistles
 * the dog at a second one), whistles the dog at a far stray, otherwise walks round behind the flock and pushes it
 * towards the gate (over the nearest bridge when the stream is between them).
 */
/** When each wolf was first seen after the sheep, per day (for the slower, human-like bot). */
const seen = new WeakMap<DayState, Map<number, number>>()

/** `react`: seconds before the bot reacts to a wolf (0 = at once; about 1.5–2 is a person who notices late). */
export function herdInput(state: DayState, react = 0): DayInput {
  const { shepherd: sh, flock, valley } = state
  const input: DayInput = { target: null, dir: null, whistle: false, sendDog: null }
  if (flock.out === 0) return input

  // Wolves after the sheep: the nearest one is his, the dog gets the next.
  const firstSeen = seen.get(state) ?? new Map<number, number>()
  seen.set(state, firstSeen)
  for (const w of state.wolves) {
    if (w.state === 'stalking' || w.state === 'herding') {
      if (!firstSeen.has(w.id)) firstSeen.set(w.id, state.time)
    } else firstSeen.delete(w.id)
  }
  const hunting = state.wolves.filter(
    (w) => state.time - (firstSeen.get(w.id) ?? Infinity) >= react && (w.state === 'herding' || (w.state === 'stalking' && Math.hypot(w.x - flock.x, w.y - flock.y) < 26)),
  )
  if (hunting.length) {
    hunting.sort((a, b) => Math.hypot(a.x - sh.x, a.y - sh.y) - Math.hypot(b.x - sh.x, b.y - sh.y))
    if (hunting.length > 1 && state.whistle.cooldown === 0) input.whistle = true
    if (sh.chase !== hunting[0].id) input.chase = hunting[0].id
    return input
  }
  if (sh.chase >= 0) return input

  // The groups (sheep within 10 m of each other). Several: drive the one farthest from the gate to the nearest
  // other group. One: drive it to the gate (over the nearest bridge when the stream is in the way).
  const gateX = (valley.gate.x0 + valley.gate.x1) / 2
  const groups = clusters(state)
  if (!groups.length) return input
  const gateDist = (c: Cluster) => Math.hypot(c.x - gateX, c.y - valley.gate.y)
  groups.sort((a, b) => gateDist(b) - gateDist(a))
  const herd = groups[0]
  let goal: Vec = { x: gateX, y: valley.gate.y + 3 }
  if (groups.length > 1) {
    const near = groups.slice(1).reduce((a, c) => (Math.hypot(c.x - herd.x, c.y - herd.y) < Math.hypot(a.x - herd.x, a.y - herd.y) ? c : a))
    goal = { x: near.x, y: near.y }
  }
  if (herd.y < streamAt(herd.x) && goal.y > streamAt(goal.x) && valley.bridges.length) {
    const b = valley.bridges.reduce((a, c) => (Math.abs(c.x - herd.x) < Math.abs(a.x - herd.x) ? c : a))
    goal = Math.abs(herd.x - b.x) > 3 ? { x: b.x, y: b.y - 5 } : { x: b.x, y: b.y + 8 }
  }
  const cx = herd.x
  const cy = herd.y
  const spread = herd.spread
  const ux0 = cx - goal.x
  const uy0 = cy - goal.y
  const ul = Math.hypot(ux0, uy0) || 1
  const ux = ux0 / ul
  const uy = uy0 / ul
  // Behind the group, on the far side from the goal.
  const back = Math.min(HERD_PRESSURE - 2, spread + 4)
  let tx = cx + ux * back
  let ty = cy + uy * back
  tx = Math.min(WOODS.x1 - 2, Math.max(WOODS.x0 + 2, tx))
  ty = Math.max(WOODS.y0 + 2, ty)
  // Going round, not through: orbit the group in steps of at most 50° until he is behind it.
  const R = spread + 8
  const as = Math.atan2(sh.y - cy, sh.x - cx)
  const at = Math.atan2(uy, ux)
  let turn = at - as
  while (turn > Math.PI) turn -= Math.PI * 2
  while (turn < -Math.PI) turn += Math.PI * 2
  if (Math.abs(turn) > 0.9 && Math.hypot(sh.x - cx, sh.y - cy) < R + 12) {
    const a = as + Math.sign(turn) * 0.9
    tx = cx + Math.cos(a) * R
    ty = cy + Math.sin(a) * R
  }
  const dx = tx - sh.x
  const dy = ty - sh.y
  const d = Math.hypot(dx, dy)
  if (d > 1.5) input.dir = { x: dx / d, y: dy / d }
  else input.dir = { x: -ux * 0.75, y: -uy * 0.75 }
  return input
}

interface Cluster extends Vec {
  n: number
  spread: number
}

/** Sheep out on the pasture in groups: single linkage at 10 m. */
function clusters(state: DayState): Cluster[] {
  const out = state.sheep.filter((s) => s.state === 'out')
  const group = out.map((_, i) => i)
  const find = (i: number): number => (group[i] === i ? i : (group[i] = find(group[i])))
  for (let i = 0; i < out.length; i++)
    for (let j = i + 1; j < out.length; j++) if (Math.hypot(out[i].x - out[j].x, out[i].y - out[j].y) < 10) group[find(i)] = find(j)
  const by = new Map<number, Vec[]>()
  out.forEach((s, i) => {
    const k = find(i)
    by.set(k, [...(by.get(k) ?? []), s])
  })
  return [...by.values()].map((m) => {
    const x = m.reduce((a, p) => a + p.x, 0) / m.length
    const y = m.reduce((a, p) => a + p.y, 0) / m.length
    const spread = Math.max(1, ...m.map((p) => Math.hypot(p.x - x, p.y - y)))
    return { x, y, n: m.length, spread }
  })
}
