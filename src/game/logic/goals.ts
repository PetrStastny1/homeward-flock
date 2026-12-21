import { RAM_FLEECE } from './config.ts'
import type { DayResult, DayState } from './day.ts'
import { cheeseFrom } from './day.ts'
import { lambCounts } from './events.ts'
import type { LevelSpec } from './level.ts'

/** v1: what the salaš buildings do on the pasture (see salas.ts for the tiers). */
export interface Perks {
  /** Wider gate with a funnel (fences 1). */
  fenced: boolean
  /** Wolves keep out of the home meadow (fences 2). */
  wolfFence: boolean
  /** Radius of that home meadow (fences 3 widens it). */
  meadowRadius: number
  dogs: number
  /** Dog pace factor (kennel 2). */
  dogSpeed: number
  /** The shortcut bridge over the stream. */
  bridge: boolean
  /** Dairy tier: 0 none, 1–3 (milk per cheese). */
  dairy: number
}

export function goalMet(level: LevelSpec, r: DayResult): boolean {
  const target = level.goal.target
  switch (level.goal.type) {
    case 'wool':
      return r.wool >= target - 1e-6
    case 'home':
      return r.allHome
    case 'lambs':
      return r.lambsHome >= target
    case 'fog':
      return r.home >= target
    case 'ram':
      return r.ramHome && r.ramWool >= RAM_FLEECE - 1e-6
    case 'cheese':
      return r.cheese >= target
    case 'herbs':
      return r.herbs >= target
    case 'herd':
      return r.home >= target
  }
}

/**
 * The goal's live reading for the HUD tracker: `value` of `target` (wool on the pasture and in the pen, lambs
 * home or following, cheese the milk would make tonight…), and whether it is already sure.
 */
export function goalProgress(state: DayState): { value: number; target: number; done: boolean } {
  const level = state.level
  if (!level) return { value: 0, target: 0, done: false }
  const target = level.goal.target
  const alive = state.sheep.filter((s) => s.state === 'out' || s.state === 'penned')
  switch (level.goal.type) {
    case 'wool': {
      const value = alive.reduce((a, s) => a + s.wool, 0)
      return { value, target, done: false }
    }
    case 'home': {
      const home = state.sheep.filter((s) => s.state === 'penned').length
      return { value: home, target: state.sheep.length, done: false }
    }
    case 'lambs': {
      const value = state.lambs.filter((l) => lambCounts(state, l) || l.state === 'following').length
      return { value, target, done: false }
    }
    case 'fog': {
      const home = state.sheep.filter((s) => s.state === 'penned').length
      return { value: home, target, done: home >= target }
    }
    case 'ram': {
      const ram = state.sheep.find((s) => s.kind === 'ram')
      return { value: ram ? Math.min(ram.wool, RAM_FLEECE) : 0, target: RAM_FLEECE, done: false }
    }
    case 'cheese': {
      const milk = alive.reduce((a, s) => a + s.milk, 0)
      return { value: cheeseFrom(milk, state.perks.dairy), target, done: false }
    }
    case 'herd': {
      const home = state.sheep.filter((s) => s.state === 'penned').length
      return { value: home, target, done: home >= target }
    }
    case 'herbs': {
      const value = state.herbsPicked.filter(Boolean).length
      return { value, target, done: value >= target }
    }
  }
}
