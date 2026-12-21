import { SHEAR_SPOT, offerVisible, ready, type IdleInput, type IdleState } from './idle.ts'
import type { Vec } from './vec.ts'

/**
 * A plain salaš player for the economy check and the tests: goes at a wolf after the sheep, buys the first ring
 * it can pay, collects the cash, shears at the shearing spot until the basket is full, feeds the wheel and the
 * press, carries what they made to the stall. `react`: seconds before it notices a wolf.
 */
export function idleBotInput(state: IdleState, react = 0): IdleInput {
  const goal = idleBotGoal(state, react)
  if (!goal) return { dir: null }
  const sh = state.day.shepherd
  const dx = goal.x - sh.x
  const dy = goal.y - sh.y
  const d = Math.hypot(dx, dy)
  return d < 0.6 ? { dir: null } : { dir: { x: dx / d, y: dy / d } }
}

const ORDER = ['sheep', 'basket', 'crook', 'wheel', 'towerW', 'fence', 'dog', 'stall', 'towerE', 'dairy', 'press', 'helper', 'bridge'] as const
const seenAt = new WeakMap<IdleState, Map<number, number>>()

export function idleBotGoal(state: IdleState, react = 0): Vec | null {
  const sh = state.day.shepherd
  const seen = seenAt.get(state) ?? new Map<number, number>()
  seenAt.set(state, seen)
  const wolves = state.day.wolves.filter((w) => w.state === 'stalking' || w.state === 'herding')
  for (const w of wolves) if (!seen.has(w.id)) seen.set(w.id, state.time)
  for (const id of seen.keys()) if (!wolves.some((w) => w.id === id)) seen.delete(id)
  const noticed = wolves.filter((w) => state.time - (seen.get(w.id) ?? state.time) >= react)
  if (noticed.length) {
    const herding = noticed.find((w) => w.state === 'herding')
    return herding ?? noticed.reduce((a, w) => (Math.hypot(w.x - sh.x, w.y - sh.y) < Math.hypot(a.x - sh.x, a.y - sh.y) ? w : a))
  }
  const wheel = state.stations[0]
  const press = state.stations[1]
  const full = state.carry.length >= state.basket
  const raw = state.carry.filter((k) => k === 'wool' || k === 'milk').length
  const goods = state.carry.length - raw
  const by = (p: Vec) => Math.hypot(p.x - sh.x, p.y - sh.y) < 2.4
  for (const id of ORDER) {
    const o = state.offers.find((x) => x.id === id)!
    if (offerVisible(state, o) && state.coins + o.paid >= o.prices[o.level]) return o.at
  }
  if (state.carry.includes('wool') && by(wheel.input)) return wheel.input
  if (state.carry.includes('milk') && press.built && by(press.input)) return press.input
  if (goods && by(state.stall.drop)) return state.stall.drop
  if (state.stall.coins >= 80 || (state.stall.coins >= 25 && raw === 0)) return state.stall.cash
  const waiting = state.day.sheep.some((s) => ready(state, s))
  // The basket empty of raw goods and yarn or cheese waiting at the pads: take it to the stall first.
  const made = wheel.ready + (press.built ? press.ready : 0)
  if (raw === 0 && !full && !state.helper && made >= Math.min(4, state.basket - goods)) return wheel.ready > 0 ? wheel.output : press.output
  if (!full && waiting && goods === 0) return SHEAR_SPOT
  if (state.carry.includes('wool')) return wheel.input
  if (state.carry.includes('milk') && press.built) return press.input
  if (!full && !state.helper) {
    if (wheel.ready > 0) return wheel.output
    if (press.built && press.ready > 0) return press.output
  }
  if (goods) return state.stall.drop
  if (state.stall.coins > 0) return state.stall.cash
  return SHEAR_SPOT
}
