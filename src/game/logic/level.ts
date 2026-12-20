import type { DayRecipe } from './config.ts'
import type { Vec } from './vec.ts'

/**
 * v1 levels. One level is one day on the pasture with one goal and 1–3 stars. The chapter's levels are generated
 * from the recipe in campaign.ts by `npm run levels` (tools/levels.ts), with the star thresholds measured by the
 * bots, into src/content/levels.json. Never edit that file by hand.
 */

/** What the day asks for. Each has its own icon on the day card and in the HUD. */
export type GoalType =
  /** Bring home at least `target` wool. */
  | 'wool'
  /** Every sheep home before dark. */
  | 'home'
  /** Find `target` lost lambs and bring them home. */
  | 'lambs'
  /** A foggy day: at least `target` sheep home. */
  | 'fog'
  /** The ram for the fair: home with a fleece of at least RAM_FLEECE (only the alpine meadow grows it). */
  | 'ram'
  /** At least `target` cheeses from the milk of the ewes that grazed clover. */
  | 'cheese'
  /** Pick at least `target` herb bunches. */
  | 'herbs'

export type EventKind = 'none' | 'fog' | 'lamb' | 'cabbage'

/** What a level brings to the salaš (a building tier offered for coins, a gift, a new event). */
export type UnlockId =
  | 'shed1'
  | 'shed2'
  | 'shed3'
  | 'kennel1'
  | 'kennel2'
  | 'kennel3'
  | 'fences1'
  | 'fences2'
  | 'fences3'
  | 'pens1'
  | 'pens2'
  | 'pens3'
  | 'dairy1'
  | 'dairy2'
  | 'dairy3'
  | 'bridge1'
  | 'hatBlack'
  | 'hatStraw'
  | 'hatGreen'
  | 'cloakBlue'
  | 'cloakOchre'
  | 'bellGold'

export interface Rect {
  x0: number
  y0: number
  x1: number
  y1: number
}

export interface LevelSpec extends DayRecipe {
  id: number
  chapter: number
  /** Every 5th level: the fair in the village, a special goal, ribbons. */
  fair: boolean
  /** Level 20: the hardest day of the chapter. */
  finale: boolean
  seed: number
  length: number
  wolfTimes: readonly number[]
  event: EventKind
  /** Fog from … to, day fractions. */
  fog: { from: number; to: number } | null
  /** Where the lost lambs hide. */
  lambs: readonly Vec[]
  /** The neighbour's cabbage field. */
  cabbage: Rect | null
  /** Herb bunches to pick. */
  herbs: readonly Vec[]
  /** One sheep is the ram with a ribbon (fair days). */
  ram: boolean
  goal: { type: GoalType; target: number }
  /** Third star: the goal, everyone home, and at least this much wool. */
  bonusWool: number
  /** What the level brings to the salaš once reached. */
  unlock: readonly UnlockId[]
  /** Results of the bot check (tools/levels.ts), for the docs and the tests. */
  check?: LevelCheck
}

export interface LevelCheck {
  /** Share of runs that met the goal: careful bot with no bought upgrades, and with the expected ones. */
  bare: number
  upgraded: number
  /** Share of runs with 3 stars for the careful bot with the expected upgrades. */
  three: number
  naive: number
  runs: number
}

export function isLevel(recipe: DayRecipe): recipe is LevelSpec {
  return 'goal' in recipe
}
