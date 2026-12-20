import { EAT_RATE, GRASS_REGROW, WOOL_RATE, recipeForDay } from './config.ts'
import { perksOf, type DayState } from './day.ts'
import { seeded } from './rng.ts'
import { createValley } from './valley.ts'

/**
 * A day in progress as plain JSON, so quitting mid-day and coming back resumes it exactly. The valley is rebuilt
 * from the seed; only what changes during the day is kept (bodies, clocks, eaten grass, the random position).
 */
export interface DaySnapshot {
  version: 1
  day: number
  seed: number
  rand: number
  /** Grass left per tile, in thousandths. */
  grass: number[]
  state: Omit<DayState, 'valley' | 'recipe' | 'rand' | 'result'>
}

export function snapshotDay(state: DayState): DaySnapshot | null {
  if (state.result) return null
  const { valley, recipe: _recipe, rand, result: _result, ...rest } = state
  return { version: 1, day: state.day, seed: state.seed, rand: rand.state, grass: Array.from(valley.grass, (g) => Math.round(g * 1000)), state: structuredClone(rest) }
}

/** Null when the snapshot does not fit this build (another shape or grid): the day then starts from morning. */
export function restoreDay(snapshot: DaySnapshot): DayState | null {
  if (snapshot?.version !== 1 || !snapshot.state || !Array.isArray(snapshot.grass)) return null
  const level = snapshot.state.level ?? null
  const recipe = level ?? recipeForDay(snapshot.day)
  const perks = snapshot.state.perks ?? perksOf(snapshot.state.upgrades)
  const valley = createValley(recipe, snapshot.seed, perks.fenced, perks.bridge)
  if (snapshot.grass.length !== valley.grass.length) return null
  snapshot.grass.forEach((g, i) => (valley.grass[i] = g / 1000))
  const rand = seeded(0)
  rand.state = snapshot.rand >>> 0
  const state = { ...structuredClone(snapshot.state), recipe, valley, rand, result: null }
  // v4 saves have no pursuit clock or assist flag.
  state.shepherd.chaseFor ??= 0
  state.assist ??= true
  // v5 saves have no home trip or homing flag.
  state.home ??= { travel: 0, departAt: state.length, checkedAt: -1, called: false }
  state.homing ??= false
  for (const w of state.wolves) w.bonked ??= false
  for (const s of state.sheep) {
    s.strayed ??= false
    s.milk ??= 0
    s.village ??= false
  }
  // v6 saves have no level, perks, rates or events.
  state.level ??= null
  state.perks ??= perks
  state.rates ??= { wool: WOOL_RATE, eat: EAT_RATE, regrow: GRASS_REGROW }
  state.travel ??= false
  state.lambs ??= []
  state.herbsPicked ??= valley.herbs.map(() => false)
  state.cabbage ??= 0
  state.fog ??= 0
  state.bonks ??= 0
  return state
}
