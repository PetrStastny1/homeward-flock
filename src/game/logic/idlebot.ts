import { offerVisible, type IdleInput, type IdleState } from './idle.ts'
import type { Vec } from './vec.ts'

/**
 * A plain salaš player for the economy check and the tests: collects the cash, sells what it carries, feeds the
 * wheel and the press, buys the cheapest ring it can afford (in the order a person would), chases a wolf after
 * the sheep, otherwise shears the nearest full sheep.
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

const ORDER = ['sheep', 'basket', 'wheel', 'dog', 'dairy', 'meadow', 'press', 'helper', 'bridge'] as const

export function idleBotGoal(state: IdleState, react = 0): Vec | null {
  const sh = state.day.shepherd
  const wolf = state.day.wolves.find((w) => w.state === 'stalking' || w.state === 'herding')
  if (wolf && state.time - (seenAt.get(state)?.get(wolf.id) ?? state.time) >= react) return wolf
  if (wolf) {
    const m = seenAt.get(state) ?? new Map<number, number>()
    if (!m.has(wolf.id)) m.set(wolf.id, state.time)
    seenAt.set(state, m)
  }
  const wheel = state.stations[0]
  const press = state.stations[1]
  const full = state.carry.length >= state.basket
  const ready = state.day.sheep.filter((s) => s.state === 'out' && (s.wool >= 1 || (press.built && s.milk >= 1)))
  const raw = state.carry.filter((k) => k === 'wool' || k === 'milk').length
  const goods = state.carry.length - raw
  // A ring it can pay is the first thing it does (a person sees the golden ring and walks into it).
  for (const id of ORDER) {
    const o = state.offers.find((x) => x.id === id)!
    if (offerVisible(state, o) && o.level < o.prices.length && state.coins + o.paid >= o.prices[o.level]) return o.at
  }
  const by = (p: Vec) => Math.hypot(p.x - sh.x, p.y - sh.y) < 3
  // Finish what it started at a pad.
  if (state.carry.includes('wool') && by(wheel.input)) return wheel.input
  if (state.carry.includes('milk') && press.built && by(press.input)) return press.input
  if (goods && by(state.stall.drop)) return state.stall.drop
  if (state.stall.coins >= 80 || (state.stall.coins >= 25 && raw === 0)) return state.stall.cash
  const made = wheel.ready + (press.built ? press.ready : 0)
  const rawReady = ready.length > 0 && !full && goods === 0 && (raw > 0 || made < state.basket / 2 || !!state.helper)
  if (rawReady) return ready.reduce((a, b) => (Math.hypot(b.x - sh.x, b.y - sh.y) < Math.hypot(a.x - sh.x, a.y - sh.y) ? b : a))
  if (state.carry.includes('wool')) return wheel.input
  if (state.carry.includes('milk') && press.built) return press.input
  if (!full && !state.helper) {
    if (wheel.ready > 0) return wheel.output
    if (press.built && press.ready > 0) return press.output
  }
  if (goods) return state.stall.drop
  if (state.stall.coins > 0) return state.stall.cash
  return { x: 100, y: 214 }
}

const seenAt = new WeakMap<IdleState, Map<number, number>>()
