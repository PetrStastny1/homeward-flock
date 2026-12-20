import { PURSUIT_CLOSE, PURSUIT_MAX_LEAD, SHEPHERD_SPEED, SHEPHERD_SPRINT } from './config.ts'
import type { DayEvent, DayState, Wolf } from './day.ts'
import { findPath } from './path.ts'
import type { Vec } from './vec.ts'

/** The shepherd's speed while he runs after a wolf. */
export const PURSUIT_SPEED = SHEPHERD_SPEED * SHEPHERD_SPRINT

/**
 * Earliest time t ≥ 0 at which a chaser at `from` running at `speed` can meet a target now at `at` moving at the
 * constant velocity `vel`. Infinity when the target outruns him for good.
 */
export function interceptTime(from: Vec, speed: number, at: Vec, vel: Vec): number {
  const rx = at.x - from.x
  const ry = at.y - from.y
  const c = rx * rx + ry * ry
  if (c < 1e-9) return 0
  // |r + v t| = speed t  →  (v·v − s²) t² + 2 (r·v) t + r·r = 0
  const a = vel.x * vel.x + vel.y * vel.y - speed * speed
  const b = 2 * (rx * vel.x + ry * vel.y)
  if (Math.abs(a) < 1e-9) return b < 0 ? -c / b : Infinity
  const disc = b * b - 4 * a * c
  if (disc < 0) return Infinity
  const sq = Math.sqrt(disc)
  const t1 = (-b - sq) / (2 * a)
  const t2 = (-b + sq) / (2 * a)
  const lo = Math.min(t1, t2)
  const hi = Math.max(t1, t2)
  if (lo >= 0) return lo
  if (hi >= 0) return hi
  return Infinity
}

/**
 * Where to run to meet the target: its position led by its velocity for the intercept time, capped at `maxLead`
 * seconds (a wolf turns, so a long lead is a guess; a target that cannot be caught is headed off at the cap).
 */
export function interceptPoint(from: Vec, speed: number, at: Vec, vel: Vec, maxLead: number): Vec {
  const t = interceptTime(from, speed, at, vel)
  const lead = Math.min(maxLead, t)
  return { x: at.x + vel.x * lead, y: at.y + vel.y * lead }
}

/** A wolf worth running after: on its way in, hunting, or driving a sheep off. A fleeing wolf is let go. */
export function pursuable(wolf: Wolf | undefined): wolf is Wolf {
  return !!wolf && (wolf.state === 'warning' || wolf.state === 'stalking' || wolf.state === 'herding')
}

/** The point the shepherd runs at this step when he is after `wolf`. */
export function pursuitAim(state: DayState, wolf: Wolf): Vec {
  const s = state.shepherd
  // A warning wolf stands at the forest edge (its velocity is stale from its last run).
  if (wolf.state === 'warning' || Math.hypot(wolf.x - s.x, wolf.y - s.y) < PURSUIT_CLOSE) return { x: wolf.x, y: wolf.y }
  return interceptPoint(s, PURSUIT_SPEED, wolf, { x: wolf.vx, y: wolf.vy }, PURSUIT_MAX_LEAD)
}

/** Sets the shepherd after a wolf (a tap, or the assist when a wolf grabs a sheep next to him). */
export function startPursuit(state: DayState, wolfId: number, auto: boolean, events: DayEvent[]): boolean {
  const s = state.shepherd
  if (!pursuable(state.wolves[wolfId])) return false
  if (s.chase === wolfId) return true
  s.chase = wolfId
  s.chaseFor = 0
  s.repath = 0
  s.path = []
  events.push({ type: 'pursue', wolf: wolfId, auto })
  return true
}

/**
 * After a pursuit ends on its own (the crook landed, the wolf fled, or he gave up), the shepherd walks back and
 * stops at the near edge of the flock: his sheep follow him, so standing at the forest would pull them there.
 */
export function returnToFlock(state: DayState): void {
  const s = state.shepherd
  s.chase = -1
  s.chaseFor = 0
  s.dest = null
  s.path = []
  // With the Home button on, he picks the walk home up again from here (day.ts re-plans the path).
  if (state.homing) return
  const { flock } = state
  if (flock.out === 0) return
  const dx = s.x - flock.x
  const dy = s.y - flock.y
  const d = Math.hypot(dx, dy)
  const edge = flock.spread + 3
  if (d <= edge + 1) return
  const goal = { x: flock.x + (dx / d) * edge, y: flock.y + (dy / d) * edge }
  s.path = findPath(state.valley, s, goal)
  s.dest = s.path.length ? s.path[s.path.length - 1] : null
}
