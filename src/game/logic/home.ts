import { HOME_CALL_LEAD, HOME_PACE, HOME_REPLAN, HOME_SLACK, PEN } from './config.ts'
import type { DayEvent, DayState } from './day.ts'
import { findPath } from './path.ts'
import type { Vec } from './vec.ts'

/**
 * v6 "time to go home". Petr chased wolves off and then could not get the flock back before night. The day now
 * works out, live, how long the walk home takes from where the flock is (along the real path round rocks, the
 * stream and the pen fence), and from that the latest safe departure: the moment the flock must set off to be
 * in at sunset. It drives the HUD timer, the marker on the sun arc, the home call (banner, glow, arrow, pen
 * pulse, horn, vibration) and the human-like bot. The moonlit grace after sunset is spare time, never planned on.
 */

/** Inside the pen, a few metres past the gate: where the Home button walks the shepherd. */
export function homeGoal(state: DayState): Vec {
  const { gate } = state.valley
  return { x: (gate.x0 + gate.x1) / 2, y: Math.min(PEN.y1 - 3, gate.y + 6) }
}

/** Length of a walk from `from` along the waypoints. */
export function pathLength(from: Vec, path: readonly Vec[]): number {
  let total = 0
  let at = from
  for (const p of path) {
    total += Math.hypot(p.x - at.x, p.y - at.y)
    at = p
  }
  return total
}

/**
 * Seconds the flock needs to get from `from` into the pen with the Home button: the path to the pen at the
 * homing herd pace, plus slack for gathering the flock and the squeeze through the gate.
 */
export function travelTime(state: DayState, from: Vec): number {
  const metres = pathLength(from, findPath(state.valley, from, homeGoal(state)))
  return metres / HOME_PACE + HOME_SLACK
}

/** Day clock (seconds) of the latest safe departure from `from`: sunset minus the walk home. */
export function safeDeparture(state: DayState, from: Vec = state.flock): number {
  return state.length - travelTime(state, from)
}

/**
 * Keeps `state.home` current (re-planned every HOME_REPLAN seconds, so it moves live as the flock wanders) and
 * raises the home call once, HOME_CALL_LEAD seconds before the safe departure.
 */
export function updateHomeTrip(state: DayState, events: DayEvent[]): void {
  const home = state.home
  if (state.flock.out > 0 && (home.checkedAt < 0 || state.time >= home.checkedAt + HOME_REPLAN)) {
    home.checkedAt = state.time
    home.travel = travelTime(state, state.flock)
    home.departAt = state.length - home.travel
  }
  if (!home.called && state.started && state.flock.out > 0 && state.time >= home.departAt - HOME_CALL_LEAD) {
    home.called = true
    events.push({ type: 'homeCall' })
  }
}

/** Seconds left until the safe departure (negative once it has passed). */
export function untilDeparture(state: DayState): number {
  return state.home.departAt - state.time
}
